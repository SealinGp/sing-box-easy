import { test, expect } from 'bun:test'
import { ruleSetReferences, traceOwner } from './referenceIndex'
import type { ManagedSnapshot } from './client'
const nested = { type: 'logical', rules: [{ rule_set: ['media', 'media'] }, { rule_set: 'news' }] }
const member = { rule_set: 'media', outbound: 'direct' }
const snapshot = {
  config_revision: 'disk',
  revision: 'metadata',
  rule_sets: ['media', 'news', 'free'],
  policies: [
    {
      id: 'p',
      name: 'P',
      status: 'synced',
      conditions: [{ kind: 'rule_set', values: ['media'] }],
      route_members: [member],
    },
  ],
  route_rules: [nested, member],
  dns_rules: [nested],
} as unknown as ManagedSnapshot
test('references count nested independent rules once and omit managed rows', () => {
  const links = ruleSetReferences(snapshot)
  expect(links.get('media')).toMatchObject({ policies: [{ id: 'p' }], route: [1], dns: [1] })
  expect(links.get('free')).toEqual({ policies: [], route: [], dns: [] })
  expect(ruleSetReferences({ ...snapshot, recovery: true }).size).toBe(0)
})
test('diagnosis links require the exact core file and unique ownership', () => {
  expect(traceOwner(snapshot, 'disk', 1)?.id).toBe('p')
  expect(traceOwner(snapshot, 'metadata', 1)).toBeUndefined()
  expect(traceOwner({ ...snapshot, route_rules: [member, member] }, 'disk', 1)).toBeUndefined()
  expect(
    traceOwner({ ...snapshot, policies: [...snapshot.policies, ...snapshot.policies] }, 'disk', 1),
  ).toBeUndefined()
})
