import { expect, test } from 'bun:test'
import type { Preview } from '../../shared/config/downloads/client'
import { migrationRequest, migrationToken } from './migration'

test('persistence is explicit and does not carry over to another finding', () => {
  expect(migrationRequest('store_rdrc', 'a')).toBeUndefined()
  expect(migrationRequest('store_rdrc', 'a', 'persist')?.choice).toBe('persist')
  expect(migrationRequest('numeric_delay', 'a', 'persist')?.choice).toBeUndefined()
  expect(migrationRequest('numeric_delay', '')).toBeUndefined()
})

test('manual, stale and read-only previews have no save action', () => {
  const draft = migrationRequest('numeric_delay', 'a')
  const plan: Preview = {
    mode: 'migration',
    source: 'numeric_delay',
    revision: 'a',
    id: 'token',
    candidate: 'b',
    client: { tag: '' },
    version: '1.14.7',
    warnings: 0,
    new_default: false,
    edits: [{ path: 'delay', tags: [] }],
  }
  expect(migrationToken(plan, draft, true)).toBe('token')
  expect(migrationToken(plan, draft, false)).toBeUndefined()
  for (const change of [
    { manual: true },
    { source: 'duration_delay' },
    { revision: 'b' },
    { edits: [] },
  ]) {
    expect(migrationToken({ ...plan, ...change }, draft, true)).toBeUndefined()
  }
})
