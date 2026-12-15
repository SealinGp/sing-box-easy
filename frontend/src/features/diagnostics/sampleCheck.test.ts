import { test, expect } from 'bun:test'
import type { DnsProbeResult } from './dnsprobe'
import { createDnsCheck, createSampleCheck } from './sampleCheck'
test('independent probes keep prior evidence after failure, ignore late replies and do not duplicate', async () => {
  let calls = 0
  let finish!: (r: string) => void
  const dns = createSampleCheck(async (input: string) => {
    calls++
    if (input === 'fail') throw new Error()
    if (input === 'slow') return new Promise<string>((resolve) => (finish = resolve))
    return input
  })
  const route = createSampleCheck(async (input: string) => input)
  await Promise.all([dns.run('a'), route.run('b')])
  const time = dns.checked.value
  await dns.run('fail')
  expect(dns.checked.value).toBe(time)
  expect(dns.stale.value).toBeTrue()
  expect(dns.result.value).toBe('a')
  expect(route.result.value).toBe('b')
  const pending = dns.run('slow')
  await dns.run('duplicate')
  dns.invalidate()
  await dns.run('new')
  finish('late')
  await pending
  expect(dns.result.value).toBe('new')
  expect(calls).toBe(4)
  expect(dns.failure.value).toBe('')
})

test('a successful transport with a failed live lookup keeps the previous answer and time', async () => {
  const valid: DnsProbeResult = {
    domain: 'sample.test',
    query_type: 'A',
    live: { status: 0, answers: [], elapsed_ms: 1 },
    attribution: {
      rules: [],
      matched_index: -1,
      server: 'local',
      strategy: '',
      final_used: true,
      exact: true,
      unevaluated_before: 0,
    },
    logged_matches: [],
    servers: [],
    disagreement: false,
  }
  let response = valid
  const check = createDnsCheck(async () => response)
  const request = { domain: 'sample.test', type: 'A' as const, compare_servers: false }
  await check.run(request)
  const time = check.checked.value
  for (const error of [
    { ...valid, live_error: 'offline' },
    { ...valid, live: undefined },
  ]) {
    response = error
    await check.run(request)
    expect(check.failure.value).toBe('failed')
    expect(check.stale.value).toBeTrue()
    expect(check.result.value).toBe(valid)
    expect(check.checked.value).toBe(time)
  }
})
