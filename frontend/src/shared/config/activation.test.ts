import { test, expect } from 'bun:test'
import { createActivation } from './activation'
import type { Revisions } from './downloads/client'
const pending: Revisions = { saved: 'a', active: 'b', state: 'pending' }
test('revision checks coalesce, stale responses cannot restore pending after reset', async () => {
  let finish!: (v: Revisions) => void
  const state = createActivation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const p = state.refresh()
  expect(state.refresh()).toBe(p)
  state.reset()
  finish(pending)
  await p
  expect(state.current.value).toBeUndefined()
})
test('restart rechecks the saved revision and never retries a failed command', async () => {
  let current = pending
  let calls = 0
  const state = createActivation(async () => current)
  await state.refresh()
  current = { ...pending, saved: 'new' }
  const run = async () => {
    calls++
    throw Error('lost')
  }
  await state.restart(run)
  expect(calls).toBe(0)
  expect(state.issue.value).toBe('changed')
  await Promise.all([state.restart(run), state.restart(run)])
  expect(calls).toBe(1)
  expect(state.issue.value).toBe('restartFailed')
})
