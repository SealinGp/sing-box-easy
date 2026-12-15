import { test, expect } from 'bun:test'
import { createSubscriptionJobs } from '../subscriptionJobs'
import { ApiError, Code } from '../../../shared/runtime/envelope'
import type { SubscriptionUpdateResult } from '../model'
const data = { added: 2, updated: 1, deleted: 0, restarted: true } as SubscriptionUpdateResult
const targets = ['a', 'b', 'c'].map((id) => ({ id, name: id }))
const yes = async () => true
test('one shared queue, retries only pre-write failures and separates probes', async () => {
  const order: string[] = []
  const jobs = createSubscriptionJobs(
    async (id) => {
      order.push(id)
      if (id === 'b') throw new ApiError(Code.InternalError, '', { reason: 'fetch_failed' })
      return { code: 0, msg: '', data }
    },
    async (sub, fail) => {
      if (sub.id === 'a') fail()
    },
    async (ms) => {
      order.push(String(ms))
    },
  )
  await Promise.all([jobs.start(targets, yes), jobs.start(targets, yes)])
  expect(order).toEqual(['a', '1000', 'b', '1000', 'c'])
  expect(jobs.rows.value.map((r) => r.phase)).toEqual(['probe_failed', 'fetch_failed', 'done'])
  await jobs.start(targets, yes, true)
  expect(order.slice(5)).toEqual(['b'])
})
test('lost response or restart failure stops further writes, cancellation sends nothing', async () => {
  for (const error of [
    Error('timeout'),
    new ApiError(Code.InternalError, '', { reason: 'restart_failed' }),
  ]) {
    let calls = 0
    const jobs = createSubscriptionJobs(async () => {
      calls++
      throw error
    })
    await jobs.start(targets, async () => false)
    expect(calls).toBe(0)
    await jobs.start(targets, yes)
    await jobs.start(targets, yes, true)
    expect(calls).toBe(1)
    expect(jobs.rows.value[1]?.phase).toBe('skipped')
  }
})

test('closing the dashboard cannot continue queued writes in a new session', async () => {
  const writes: string[] = []
  const jobs = createSubscriptionJobs(
    async (id) => {
      writes.push(id)
      return { code: 0, msg: '', data }
    },
    async () => {},
    async () => {
      jobs.dispose()
    },
  )
  await jobs.start(targets, yes)
  expect(writes).toEqual(['a'])
  expect(jobs.rows.value.length).toBe(0)
  expect(jobs.finished.value).toBe(0)
})
