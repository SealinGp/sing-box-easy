import type { ManagedPolicy, ManagedSnapshot } from './client'
import { canonical, managedPolicyDraft } from './managedPolicyDraft'
import { dnsFallback } from './policyFallback'

export type Decision = 'inherit' | 'fallback' | 'specific' | 'ip' | ''
export interface PolicyHandoff {
  tag: string
  original?: ManagedPolicy
  row: number | null
  decision: Decision
}

export function attachmentIssue(p: ManagedPolicy, tag: string) {
  if (p.dns_only) return 'dnsOnly'
  if (p.status !== 'synced') return p.status || 'missing'
  if (p.conditions.some((c) => c.kind === 'rule_set' && c.values.includes(tag))) return 'duplicate'
  if (
    p.mode === 'and' &&
    !p.conditions.some((c) => c.kind === 'rule_set' && c.values.length < 1000) &&
    (p.group_id || p.dns_server)
  )
    return 'narrowDNS'
  if (
    !p.conditions.some((c) => c.kind === 'rule_set' && c.values.length < 1000) &&
    p.conditions.length >= 32
  )
    return 'full'
  return ''
}

export function tagIssue(tag: string, snapshot: ManagedSnapshot) {
  if (snapshot.recovery) return 'recovery'
  if (!snapshot.rule_sets.includes(tag)) return 'gone'
  if (/[,\r\n\t ]/.test(tag) || tag.trim() !== tag || new TextEncoder().encode(tag).length > 253)
    return 'invalidTag'
  return ''
}

export function beginHandoff(snapshot: ManagedSnapshot, tag: string, original?: ManagedPolicy) {
  const dedicated = !!(original?.group_id || original?.dns_server)
  const ip = snapshot.ip_only_sets?.includes(tag)
  const row =
    original?.conditions.findIndex((c) => c.kind === 'rule_set' && c.values.length < 1000) ?? -1
  const handoff: PolicyHandoff = {
    tag,
    original,
    row: original?.mode === 'and' ? null : row,
    decision: ip ? 'ip' : dedicated ? 'inherit' : '',
  }
  const draft: ManagedPolicy = original
    ? managedPolicyDraft(original, snapshot)
    : {
        id: '',
        name: new TextEncoder().encode(tag).length <= 120 ? tag : '',
        group_id: '',
        outbound: '',
        mode: 'or',
        conditions: [],
        route_index: snapshot.route_rules.length,
        dns_index: 0,
      }
  if (!dedicated) draft.dns_index = dnsFallback(snapshot).position
  return { draft, handoff }
}

export function withRuleSet({ original, row, tag }: PolicyHandoff) {
  const conditions = original?.conditions ?? []
  if (row === null) return conditions
  if (row === -1) return [...conditions, { kind: 'rule_set', values: [tag] }]
  return conditions.map((c, i) => (i === row ? { ...c, values: [...c.values, tag] } : c))
}

// Project only the new alternative onto DNS when the original route had
// no resolver or used a custom match. Keep every required AND constraint.
function additionalMatch(h: PolicyHandoff, snapshot: ManagedSnapshot) {
  const simple = { rule_set: [h.tag] }
  if (h.original?.mode !== 'and') return simple
  const excluded = new Set([
    ...(snapshot.ip_only_sets ?? []),
    ...(h.original.route_only_sets ?? []),
  ])
  const rules = withRuleSet(h).map((c, i) => {
    if (i === h.row || i === h.original!.conditions.length) return simple
    if (c.kind === 'ip_cidr') return null
    const values = c.kind === 'rule_set' ? c.values.filter((tag) => !excluded.has(tag)) : c.values
    return values.length ? { [c.kind]: values } : null
  })
  if (rules.includes(null)) return null
  return rules.length === 1 ? simple : { type: 'logical', mode: 'and', rules }
}

export function prepareHandoff(
  h: PolicyHandoff,
  draft: ManagedPolicy,
  snapshot: ManagedSnapshot,
): { policy: ManagedPolicy } | { issue: string } {
  const { tag, original, decision } = h
  if (h.row === null) return { issue: 'chooseRow' }
  if (!draft.outbound) return { issue: 'chooseOutbound' }
  if (!decision) return { issue: 'chooseDNS' }
  const p = { ...draft, conditions: withRuleSet(h) }
  if (decision === 'fallback' || decision === 'ip') {
    if (decision === 'fallback' && !dnsFallback(snapshot).reliable)
      return { issue: 'unknownFallback' }
    // An exception must never clear another matcher's resolver.
    p.group_id = original?.group_id ?? ''
    p.dns_server = original?.dns_server
    p.timeout = original?.timeout
    p.fallback = original?.fallback
    if (!p.group_id && !p.dns_server) p.dns_index = original?.dns_index ?? 0
    if (original && (p.group_id || p.dns_server) && decision === 'fallback') {
      p.route_only_sets = [...new Set([...(original.route_only_sets ?? []), tag])]
    }
  } else {
    if (!p.group_id && !p.dns_server) return { issue: 'chooseResolver' }
    if (original && (decision === 'specific' || original.dns_match)) {
      const extra = additionalMatch(h, snapshot)
      if (!extra) return { issue: 'cannotProject' }
      // A stored match without a resolver was inactive. Only extend a
      // match when the user is inheriting its existing resolver.
      p.dns_match =
        decision === 'inherit' && original.dns_match
          ? { type: 'logical', mode: 'or', rules: [original.dns_match, extra] }
          : extra
    }
  }
  if (p.dns_server) p.timeout = Number(p.timeout ?? 3)
  return { policy: p }
}

export function verifyHandoff(h: PolicyHandoff, result: ManagedPolicy, snapshot: ManagedSnapshot) {
  if (h.decision === 'fallback' || h.decision === 'ip') {
    return canonical(result.dns_members ?? []) === canonical(h.original?.dns_members ?? [])
  }
  if (h.decision === 'specific') {
    const expected = additionalMatch(h, snapshot)
    if (!expected) return false
    let evaluated = false
    for (const rule of result.dns_members ?? []) {
      const { action, server, tag, timeout, method, no_drop, ...match } = rule
      if (action === 'respond') continue
      if (action !== 'evaluate' && action !== 'reject') return false
      if (canonical(match) !== canonical(expected)) return false
      if (action === 'evaluate') evaluated = true
    }
    return evaluated
  }
  function references(rule: Record<string, unknown>): boolean {
    if (rule.invert) return false
    if ([rule.rule_set].flat().includes(h.tag)) return true
    return Array.isArray(rule.rules) && rule.rules.some(references)
  }
  return !!result.dns_members?.some((rule) => rule.action === 'evaluate' && references(rule))
}

// An explicit refresh can re-open a changed policy, but must not write the
// old conditions, resolver or positions back over the new version.
export function reloadHandoff(
  s: ManagedSnapshot,
  h: PolicyHandoff,
  previous: ManagedPolicy,
  before: ManagedSnapshot,
) {
  const current = h.original && s.policies.find((p) => p.id === h.original!.id)
  const issue =
    tagIssue(h.tag, s) ||
    (h.original && !current ? 'missing' : current ? attachmentIssue(current, h.tag) : '')
  if (issue) return { issue }
  const { draft, handoff } = beginHandoff(s, h.tag, current)
  if (!current) {
    draft.name = previous.name
    draft.outbound = s.outbounds.includes(previous.outbound) ? previous.outbound : ''
  } else if (
    canonical(current.conditions) === canonical(h.original?.conditions) &&
    current.mode === h.original?.mode
  ) {
    handoff.row = h.row
  }
  // Never let the default for a dedicated resolver silently replace a
  // fallback exception, including on a second refresh awaiting consent.
  if (handoff.decision !== 'ip' && h.decision === 'ip') {
    handoff.decision = ''
  } else if (handoff.decision !== 'ip' && (h.decision === 'fallback' || h.decision === '')) {
    const unchanged =
      s.revision === before.revision &&
      s.set_kinds?.[h.tag] === before.set_kinds?.[h.tag] &&
      dnsFallback(s).reliable
    handoff.decision = unchanged ? h.decision : ''
  }
  if (handoff.decision === '' && h.decision === 'specific') {
    handoff.decision = 'specific'
    if (s.groups.some((g) => g.id === previous.group_id)) draft.group_id = previous.group_id
    if (previous.dns_server && s.servers.includes(previous.dns_server)) {
      draft.dns_server = previous.dns_server
      draft.timeout = previous.timeout
      draft.fallback = previous.fallback
    }
  }
  return { draft, handoff }
}
