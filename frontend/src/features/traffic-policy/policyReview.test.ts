import { test, expect } from 'bun:test'
import { mergePolicy, changedSections, ruleDelta, technicalRules } from './policyReview'
import { saveOnce } from './saveOnce'
import type { ManagedReceipt, ManagedPlan, ManagedSnapshot, ManagedPolicy } from './client'
const p: ManagedPolicy = {
  id: 'a',
  name: 'A',
  status: 'synced',
  outbound: 'x',
  group_id: '',
  mode: 'or',
  conditions: [],
  route_index: 0,
  dns_index: 0,
}
const before: ManagedSnapshot = {
  revision: '1',
  policies: [p],
  groups: [],
  outbounds: ['x', 'y'],
  servers: [],
  rule_sets: [],
  route_rules: [],
  dns_rules: [],
}
const latest = { ...before, revision: '2', policies: [{ ...p, outbound: 'y' }] }
const plan: ManagedPlan = {
  revision: '1',
  result_revision: '2',
  command: { action: 'save_policy' },
  affected: [],
  before: { dns: { rules: [{ server: 'a' }] } },
  after: { dns: { rules: [{ server: 'a' }] } },
}
test('preserves independent edits while requiring a decision for same-field conflicts', () => {
  expect(changedSections(before, latest)).toEqual(['policy'])
  expect(mergePolicy(before, latest, { ...p, name: 'B' }, [])?.draft).toMatchObject({
    outbound: 'y',
    name: 'B',
  })
  const mine = { ...p, outbound: 'z' }
  expect(mergePolicy(before, latest, mine, [])?.conflicts).toEqual(['outbound'])
  expect(mergePolicy(before, latest, mine, [], true)?.draft.outbound).toBe('z')
  expect(mergePolicy(before, latest, mine, [], false)?.draft.outbound).toBe('y')
  expect(mergePolicy(before, { ...latest, policies: [] }, mine, [])).toBeUndefined()
})
test('lost response only verifies the submitted revision, never automatically replays', async () => {
  let n = 0
  const service = {
    commit: async () => {
      n++
      throw Error('timeout')
    },
    list: async () => before,
  }
  expect((await saveOnce(service, plan, false)).saved).toBeFalse()
  service.list = async () => latest
  expect((await saveOnce(service, plan, true)).saved).toBeTrue()
  expect((await saveOnce(service, { ...plan, result_revision: undefined }, true)).saved).toBeFalse()
  expect(n).toBe(1)
})
test('preview respects multiplicity and redacts credentials', () => {
  expect(ruleDelta(plan, 'dns').added).toBe(0)
  expect(
    ruleDelta({ ...plan, after: { dns: { rules: [{ server: 'a' }, { server: 'a' }] } } }, 'dns')
      .added,
  ).toBe(1)
  expect(technicalRules({ items: [{ password: 'sensitive' }] })).not.toContain('sensitive')
})

test('missing or negative receipts require independent read-back evidence', async () => {
  for (const receipt of [undefined, {}, { saved: false }, { saved: 'yes' }]) {
    const service = {
      commit: async () => receipt as ManagedReceipt,
      list: async () => before,
    }
    expect((await saveOnce(service, plan, false)).saved).toBeFalse()
    service.list = async () => latest
    expect(await saveOnce(service, plan, true)).toMatchObject({
      saved: true,
      label: 'managed.ux.recovered',
    })
  }
})
