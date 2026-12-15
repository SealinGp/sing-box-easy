import { expect, test } from 'bun:test'
import type { ManagedSnapshot } from './client'
import { refreshResolverCatalog } from './managedResolverCatalog'

const original: ManagedSnapshot = {
  revision: 'before',
  config_revision: 'file-before',
  servers: ['google'],
  groups: [{ id: 'g', name: 'oversea_dns', servers: ['google'], timeout: 3, fallback: 'strict' }],
  policies: [],
  route_rules: [],
  dns_rules: [],
  rule_sets: [],
  outbounds: [],
}
const added = {
  ...original,
  revision: 'after',
  config_revision: 'file-after',
  servers: ['google', 'cloudflare'],
}

test('new resolvers are selectable and can be previewed at the current revision', () => {
  expect(refreshResolverCatalog(original, added)).toEqual(added)
})

test('refreshing options preserves conflict detection when the group was edited elsewhere', () => {
  const changed = { ...added, groups: [] }
  const result = refreshResolverCatalog(original, changed)
  expect(result.servers).toEqual(added.servers)
  expect(result.revision).toBe(original.revision)
  expect(result.groups).toEqual(original.groups)
})
