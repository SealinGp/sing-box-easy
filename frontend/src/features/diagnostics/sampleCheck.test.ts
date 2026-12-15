import { test, expect } from 'bun:test'
import { createSampleCheck } from './sampleCheck'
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
