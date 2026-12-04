import { expect, test } from 'bun:test'
import { SubProbeService } from './probeClient'
import type { ApiService } from '../../shared/runtime/http'

test('refresh probes just the refreshed subscription and respects disabled measurement', async () => {
  const requests: string[] = []
  const probe = new SubProbeService({
    post: async (url: string) => {
      requests.push(url)
      return { data: {} }
    },
  } as ApiService)
  const errors: unknown[] = []
  for (const subscription of [
    { id: 'old' },
    { id: 'on', probe_enabled: true },
    { id: 'off', probe_enabled: false },
  ]) {
    await probe.runAfterRefresh(subscription, (error) => errors.push(error))
  }
  expect(requests).toEqual(['/subscription-probes/old/run', '/subscription-probes/on/run'])
  expect(errors).toEqual([])
})

test('a probe error is reported separately after a successful refresh', async () => {
  const failure = new Error('probe unavailable')
  const probe = new SubProbeService({
    post: async () => {
      throw failure
    },
  } as unknown as ApiService)
  const errors: unknown[] = []
  await probe.runAfterRefresh({ id: 'slow' }, (error) => errors.push(error))
  expect(errors).toEqual([failure])
})
