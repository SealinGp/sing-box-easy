import { expect, test } from 'bun:test'
import type { CoreInfo, CompatibilityRule } from './coreInfo'
import { createCoreProfile, matchMigration, reviewProfile } from './coreProfile'

const target = '1.15.0-beta.1'
const download: CompatibilityRule = {
  id: 'download_detour',
  marker: 'legacy download option',
  docs: 'https://sing-box.sagernet.org/',
  fixture: 'legacy_run',
  locations: Array.from({ length: 26 }, (_, i) => ({ path: 'route.rule_set[' + i + ']' })),
  installed: 'warning',
  running: 'unknown',
  targets: { [target]: 'blocker', '1.14.0': 'warning' },
}
function profile(hash = 'first'): CoreInfo {
  return {
    version: '1.14.0',
    minimum: '1.12.12',
    maximum_tested: '1.14.9',
    supported: true,
    installed: { version: '1.14.0', source: 'executable', sha256: hash },
    running: { version: '', source: 'unavailable' },
    candidates: [
      { version: target, source: 'fixtures' },
      { version: '1.14.0', source: 'fixtures' },
    ],
    capabilities: {
      dns_evaluate: true,
      dns_respond: true,
      dns_race: true,
      dns_optimistic: true,
      dns_match_response: true,
      route_source_mac_address: true,
      route_source_hostname: true,
    },
    compatibility: {
      catalog: '1',
      revision: 'saved',
      rules: [download, { ...download, id: 'historical', locations: undefined }],
      logs: {
        source: 'file',
        lines: 51,
        events: { download_detour: [{ count: 51, version: 'unknown' }] },
      },
    },
  }
}
const response = (data: CoreInfo) => ({ code: 0 as const, msg: '', data })

test('concurrent readers share one request and late responses cannot undo same-version replacements', async () => {
  const requests: Array<(value: ReturnType<typeof response>) => void> = []
  const store = createCoreProfile(() => new Promise((resolve) => requests.push(resolve)))
  const first = store.ensure()
  void store.ensure()
  expect(requests.length).toBe(1)
  const replacement = store.refresh()
  requests[1]!(response(profile('new')))
  await replacement
  requests[0]!(response(profile()))
  await first
  expect(store.info.value?.installed?.sha256).toBe('new')
  const late = store.refresh()
  store.reset()
  requests[2]!(response(profile()))
  await late
  expect(store.info.value).toBeUndefined()
  expect(store.loaded.value).toBe(false)
})

test('a failed preflight is unknown even if an existing editor retains its previous gates', async () => {
  let fail = false
  const calls: boolean[] = []
  const store = createCoreProfile(async (evidence = false) => {
    calls.push(evidence)
    if (fail) throw new Error('offline')
    return response(profile())
  })
  await store.ensure()
  store.review(true)
  await store.ensure()
  store.review(false)
  fail = true
  const result = await store.refresh()
  expect(calls).toEqual([false, true, false])
  expect(store.failed.value).toBe(true)
  expect(store.info.value?.capabilities.dns_evaluate).toBe(true)
  expect(reviewProfile(result, target).reviewed).toBe(false)
})

test('counts distinct features and excludes historical evidence and target-only findings from navigation', () => {
  const data = profile()
  data.compatibility!.rules.push({
    ...download,
    id: 'number',
    installed: 'clear',
    targets: { [target]: 'warning', '1.14.0': 'clear' },
  })
  const review = reviewProfile(data, target)
  expect(review.findings).toHaveLength(1)
  expect(review.findings[0]?.locations).toHaveLength(26)
  expect(review.changes).toHaveLength(2)
  expect(review.blockers).toEqual([download])
  expect(reviewProfile(data, '1.14.0').comparison).toHaveLength(1)
  expect(reviewProfile(data, 'latest').reviewed).toBe(false)
  data.compatibility!.revision = ''
  expect(reviewProfile(data, target).reviewed).toBe(false)
})

test('only matching migration messages link to reviewed features', () => {
  expect(matchMigration([download], 'WARN Legacy download option is deprecated')).toBe(
    'download_detour',
  )
  expect(matchMigration([download], 'other feature will be removed')).toBe('unclassified')
  expect(matchMigration([download], 'DNS timeout')).toBeUndefined()
})
