import { describe, expect, test } from 'bun:test'
import type { ManagedPolicy, ManagedSnapshot } from './client'
import { dnsFallback } from './policyFallback'
import { onlyAddedRuleSets } from './managedResolverCatalog'
import {
  beginHandoff,
  prepareHandoff,
  reloadHandoff,
  verifyHandoff,
  attachmentIssue,
  tagIssue,
  withRuleSet,
} from './policyHandoff'

const current: ManagedPolicy = {
  id: 'abc',
  name: 'Streaming',
  mode: 'or',
  status: 'synced',
  outbound: 'proxy',
  group_id: 'g',
  conditions: [{ kind: 'rule_set', values: ['old'] }],
  dns_index: 0,
  route_index: 0,
  route_members: [{ rule_set: ['old'], action: 'route', outbound: 'proxy' }],
  dns_members: [
    { rule_set: ['old'], action: 'evaluate', tag: 'g_1', server: 'a' },
    { action: 'respond', match_response: 'g_1', response_rcode: 'NOERROR' },
  ],
}
function snapshot(): ManagedSnapshot {
  return {
    revision: 'r1',
    policies: [current],
    outbounds: ['direct', 'proxy'],
    rule_sets: ['old', 'new', 'ip'],
    ip_only_sets: ['ip'],
    set_kinds: { old: 'domain', new: 'unknown', ip: 'ip' },
    groups: [{ id: 'g', name: 'Global', servers: ['a', 'b'], fallback: 'strict', timeout: 3 }],
    servers: ['a', 'b'],
    dns_default: { source: 'final', tag: 'a', type: 'udp', detour: 'proxy' },
    route_rules: [{ action: 'sniff' }, ...current.route_members!],
    dns_rules: [
      { domain_suffix: ['.test'], server: 'a' },
      ...current.dns_members!,
      { action: 'evaluate', server: 'a', tag: 'aa', timeout: '3s' },
      { action: 'evaluate', server: 'b', tag: 'bb' },
      { action: 'respond', match_response: 'aa', race: true, response_rcode: 'NOERROR' },
      { action: 'respond', match_response: 'bb', race: true, response_rcode: 'NOERROR' },
    ],
  }
}
describe('rule set policy handoff', () => {
  test('requires an explicit outbound and DNS choice for domain, mixed and unknown sets', () => {
    for (const kind of ['domain', 'mixed', 'unknown', 'other']) {
      const s = snapshot()
      s.set_kinds!.new = kind
      const { draft, handoff } = beginHandoff(s, 'new')
      expect(draft.name).toBe('new')
      expect(draft.dns_index).toBe(3)
      expect(prepareHandoff(handoff, draft, s)).toEqual({ issue: 'chooseOutbound' })
      draft.outbound = 'proxy'
      expect(prepareHandoff(handoff, draft, s)).toEqual({ issue: 'chooseDNS' })
      handoff.decision = 'specific'
      expect(prepareHandoff(handoff, draft, s)).toEqual({ issue: 'chooseResolver' })
      draft.dns_server = 'a'
      draft.fallback = 'strict'
      expect(prepareHandoff(handoff, draft, s)).toMatchObject({
        policy: { dns_server: 'a', conditions: [{ kind: 'rule_set', values: ['new'] }] },
      })
      handoff.decision = 'fallback'
      const skipped = prepareHandoff(handoff, draft, s)
      if ('issue' in skipped) throw Error(skipped.issue)
      expect(skipped.policy.dns_server).toBeUndefined()
      expect(skipped.policy.fallback).toBeUndefined()
      expect(draft.dns_server).toBe('a')
      expect(prepareHandoff(handoff, draft, { ...s, dns_default: undefined })).toEqual({
        issue: 'unknownFallback',
      })
    }
  })
  test('inherits the resolver and actual indexes without changing the original', () => {
    const s = snapshot()
    const { draft, handoff } = beginHandoff(s, 'new', current)
    expect(handoff.decision).toBe('inherit')
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({
      policy: {
        id: current.id,
        group_id: 'g',
        outbound: 'proxy',
        dns_index: 1,
        route_index: 1,
        conditions: [{ kind: 'rule_set', values: ['old', 'new'] }],
      },
    })
    expect(current.conditions[0]?.values).toEqual(['old'])
    expect(verifyHandoff(handoff, current, s)).toBe(false)
    expect(
      verifyHandoff(
        handoff,
        {
          ...current,
          dns_members: [{ action: 'evaluate', rules: [{ rule_set: 'new' }] }],
        },
        s,
      ),
    ).toBe(true)
    handoff.decision = 'fallback'
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({
      policy: { group_id: 'g', route_only_sets: ['new'] },
    })
    expect(verifyHandoff(handoff, current, s)).toBe(true)
    expect(verifyHandoff(handoff, { ...current, dns_members: [] }, s)).toBe(false)
  })
  test('keeps explicit DNS matches intact on fallback and adds a disjunction on inheritance', () => {
    const s = snapshot()
    const dns_match = { domain_suffix: ['example.org'], query_type: ['A'] }
    const { handoff, draft } = beginHandoff(s, 'new', { ...current, dns_match })
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({
      policy: {
        dns_match: { type: 'logical', mode: 'or', rules: [dns_match, { rule_set: ['new'] }] },
      },
    })
    handoff.decision = 'fallback'
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({
      policy: { dns_match, route_only_sets: ['new'] },
    })
  })
  test('adding DNS to a route-only policy scopes it to the new alternative', () => {
    const s = snapshot()
    const { handoff, draft } = beginHandoff(s, 'new', { ...current, group_id: '', dns_members: [] })
    expect(handoff.decision).toBe('')
    handoff.decision = 'specific'
    draft.group_id = 'g'
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({
      policy: { group_id: 'g', dns_match: { rule_set: ['new'] } },
    })
  })
  test('IP-only sets skip DNS while preserving existing resolver settings', () => {
    const s = snapshot()
    const { handoff, draft } = beginHandoff(s, 'ip', current)
    expect(handoff.decision).toBe('ip')
    expect(prepareHandoff(handoff, draft, s)).toMatchObject({ policy: { group_id: 'g' } })
    expect(verifyHandoff(handoff, current, s)).toBe(true)
  })
  test('AND adds to a selected row and refuses to project required IP constraints', () => {
    const s = snapshot()
    const { handoff, draft } = beginHandoff(s, 'new', {
      ...current,
      mode: 'and',
      group_id: '',
      dns_members: [],
      conditions: [{ kind: 'ip_cidr', values: ['192.0.2.0/24'] }, ...current.conditions],
    })
    expect(prepareHandoff(handoff, draft, s)).toEqual({ issue: 'chooseRow' })
    handoff.row = 1
    expect(withRuleSet(handoff)[1]?.values).toEqual(['old', 'new'])
    handoff.decision = 'specific'
    draft.dns_server = 'a'
    expect(prepareHandoff(handoff, draft, s)).toEqual({ issue: 'cannotProject' })
  })
  test('rejects stale targets, duplicates, invalid tags and policies needing repair', () => {
    const s = snapshot()
    expect(tagIssue('new', s)).toBe('')
    expect(tagIssue('old', { ...s, recovery: true })).toBe('recovery')
    expect(tagIssue('lost', s)).toBe('gone')
    expect(tagIssue('x,y', { ...s, rule_sets: ['x,y'] })).toBe('invalidTag')
    expect(attachmentIssue(current, 'old')).toBe('duplicate')
    expect(attachmentIssue({ ...current, dns_only: true }, 'new')).toBe('dnsOnly')
    for (const status of ['missing', 'modified', 'missing_dependency'] as const)
      expect(attachmentIssue({ ...current, status }, 'new')).toBe(status)
    expect(
      attachmentIssue(
        { ...current, mode: 'and', conditions: [{ kind: 'domain', values: ['example.org'] }] },
        'new',
      ),
    ).toBe('narrowDNS')
  })
  test('a pending second rule set is additive only if DNS, routes and existing classifications still match', () => {
    const s = { ...snapshot(), config_revision: 'original' }
    const next = {
      ...s,
      revision: 'r2',
      config_revision: 'modified',
      rule_sets: [...s.rule_sets, 'another'],
      set_kinds: { ...s.set_kinds, another: 'domain' },
    }
    expect(onlyAddedRuleSets(s, next)).toBe(true)
    expect(
      onlyAddedRuleSets(s, {
        ...next,
        dns_default: { source: 'local', tag: 'local', type: 'local' },
      }),
    ).toBe(false)
    expect(onlyAddedRuleSets(s, { ...next, route_rules: [] })).toBe(false)
    expect(onlyAddedRuleSets(s, { ...next, ip_only_sets: [] })).toBe(false)
    expect(onlyAddedRuleSets(s, { ...next, set_kinds: { ...next.set_kinds, new: 'ip' } })).toBe(
      false,
    )
  })
})
describe('global DNS fallback', () => {
  test('folds a catch-all race and strict rejection before dns.final', () => {
    const s = snapshot()
    expect(dnsFallback(s)).toMatchObject({
      reliable: true,
      position: 3,
      steps: [{ index: 3, servers: ['a', 'b'], outcome: 'continue' }],
    })
    s.dns_rules.push({ action: 'reject', method: 'default', no_drop: true })
    expect(dnsFallback(s).steps[0]?.outcome).toBe('reject')
  })
  test('never interprets conditional, logical or inverted rules as a global fallback', () => {
    const s = snapshot()
    s.dns_rules = [
      { type: 'logical', rules: [{ domain: ['a'] }], server: 'a' },
      { invert: true, server: 'a' },
      { query_type: ['A'], server: 'a' },
      { server: 'b' },
    ]
    expect(dnsFallback(s)).toMatchObject({
      position: 3,
      steps: [{ servers: ['b'], outcome: 'stop' }],
    })
    s.dns_rules = [{ action: 'evaluate', server: 'a', tag: 'unmatched' }]
    expect(dnsFallback(s).reliable).toBe(false)
    s.dns_rules = []
    expect(dnsFallback(s)).toEqual({ position: 0, reliable: true, steps: [] })
  })
})

test('an explicit reload requires fresh fallback consent and picks up changed DNS without copying stale conditions', () => {
  const snap = snapshot()
  const { draft, handoff } = beginHandoff(snap, 'new')
  draft.outbound = 'proxy'
  draft.name = 'Custom'
  handoff.decision = 'fallback'
  const newer = {
    ...snap,
    revision: 'r2',
    dns_default: { source: 'first' as const, tag: 'b', type: 'udp' },
  }
  expect(reloadHandoff(newer, handoff, draft, snap)).toMatchObject({
    draft: { name: 'Custom', outbound: 'proxy' },
    handoff: { decision: '' },
  })
  const prior = beginHandoff(snap, 'new', current)
  const latest = {
    ...current,
    conditions: [{ kind: 'domain', values: ['changed.test'] }],
    group_id: '',
    dns_server: 'b',
  }
  const updated = reloadHandoff({ ...newer, policies: [latest] }, prior.handoff, prior.draft, snap)
  expect(updated).toMatchObject({
    draft: { dns_server: 'b', conditions: latest.conditions },
    handoff: { decision: 'inherit', row: -1 },
  })
  expect(reloadHandoff({ ...newer, policies: [] }, prior.handoff, prior.draft, snap)).toEqual({
    issue: 'missing',
  })
})

test('adding a resolver does not reactivate dormant DNS matches or accept a wider preview', () => {
  const s = snapshot()
  const old = { domain: ['old.example'] }
  const original = { ...current, group_id: '', dns_match: old, dns_members: [] }
  const extra = { rule_set: ['new'] }
  const broader = { type: 'logical', mode: 'or', rules: [old, extra] }
  for (const resolver of [{ group_id: 'g' }, { dns_server: 'a' }]) {
    const { handoff, draft } = beginHandoff(s, 'new', original)
    handoff.decision = 'specific'
    Object.assign(draft, resolver)
    const result = prepareHandoff(handoff, draft, s)
    if ('issue' in result) throw Error(result.issue)
    expect(result.policy.dns_match).toEqual(extra)
    expect(original.dns_match).toEqual(old)
    const evaluate = { action: 'evaluate', tag: 'x', timeout: '3s', server: 'a', ...extra }
    const respond = { action: 'respond', match_response: 'x', response_rcode: 'NOERROR' }
    const reject = { action: 'reject', method: 'default', no_drop: true, ...extra }
    const verify = (dns_members: Record<string, unknown>[]) =>
      verifyHandoff(handoff, { ...result.policy, dns_members }, s)
    expect(verify([evaluate, respond, reject])).toBe(true)
    expect(verify([{ ...evaluate, ...broader }])).toBe(false)
    expect(verify([evaluate, respond, { ...reject, ...broader }])).toBe(false)
    expect(verify([respond, reject])).toBe(false)
  }
})

test('refresh never silently replaces a fallback exception with inherited DNS', () => {
  const s = snapshot()
  const { handoff, draft } = beginHandoff(s, 'new', current)
  handoff.decision = 'fallback'
  const same = reloadHandoff(snapshot(), handoff, draft, s)
  if ('issue' in same) throw Error(same.issue)
  expect(same.handoff.decision).toBe('fallback')
  expect(prepareHandoff(same.handoff, same.draft, s)).toMatchObject({
    policy: { group_id: 'g', route_only_sets: ['new'] },
  })
  const latest = { ...s, revision: 'r2', dns_default: { ...s.dns_default!, tag: 'b' } }
  const changed = reloadHandoff(latest, handoff, draft, s)
  if ('issue' in changed) throw Error(changed.issue)
  expect(changed.handoff.decision).toBe('')
  expect(prepareHandoff(changed.handoff, changed.draft, latest)).toEqual({ issue: 'chooseDNS' })
  expect(reloadHandoff(latest, changed.handoff, changed.draft, latest)).toMatchObject({
    handoff: { decision: '' },
  })
  expect(
    reloadHandoff({ ...s, set_kinds: { ...s.set_kinds, new: 'domain' } }, handoff, draft, s),
  ).toMatchObject({
    handoff: { decision: '' },
  })
})

test('an intervening IP-only refresh cannot undo a fallback exception', () => {
  const s = snapshot()
  const { handoff, draft } = beginHandoff(s, 'new', current)
  handoff.decision = 'fallback'
  const ip = { ...s, ip_only_sets: ['ip', 'new'], set_kinds: { ...s.set_kinds, new: 'ip' } }
  const skip = reloadHandoff(ip, handoff, draft, s)
  if ('issue' in skip) throw Error(skip.issue)
  expect(skip.handoff.decision).toBe('ip')
  const restored = reloadHandoff(s, skip.handoff, skip.draft, ip)
  if ('issue' in restored) throw Error(restored.issue)
  expect(restored.handoff.decision).toBe('')
  expect(prepareHandoff(restored.handoff, restored.draft, s)).toEqual({ issue: 'chooseDNS' })
})

test('legacy rcode routes describe a terminal answer without changing the raw rule or dialing a server', () => {
  const s = snapshot()
  s.dns_rcodes = { blocked: 'REFUSED', empty: 'NOERROR' }
  const original = { action: 'route', server: 'blocked' }
  s.dns_rules = [{ domain_suffix: ['.test'], server: 'empty' }, original, { server: 'b' }]
  const fallback = dnsFallback(s)
  expect(fallback.reliable).toBe(true)
  expect(fallback.steps).toEqual([
    { index: 1, rule: { action: 'predefined', rcode: 'REFUSED' }, servers: [], outcome: 'stop' },
  ])
  expect(s.dns_rules[1]).toEqual({ action: 'route', server: 'blocked' })
  s.dns_rules = [{ server: 'empty' }]
  expect(dnsFallback(s).steps[0]?.rule).toEqual({ action: 'predefined', rcode: 'NOERROR' })
  s.dns_rules = [{ action: 'evaluate', server: 'blocked', tag: 'test' }]
  expect(dnsFallback(s).reliable).toBe(false)
})
