import { test, expect } from 'bun:test'
import { createActivation, sameRevisions } from './activation'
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
  await state.restart(state.current.value!, run)
  expect(calls).toBe(0)
  expect(state.issue.value).toBe('changed')
  await Promise.all([
    state.restart(state.current.value!, run),
    state.restart(state.current.value!, run),
  ])
  expect(calls).toBe(1)
  expect(state.issue.value).toBe('restartFailed')
})

test('service states other than pending never run the restart operation', async () => {
  for (const state of ['applied', 'unknown', 'stopped'] as const) {
    const service = createActivation(async () => ({ ...pending, state }))
    let count = 0
    await service.refresh()
    await service.restart(service.current.value!, async () => count++)
    expect(count).toBe(0)
  }
})
test('a late revision check cannot put stale state back after a newer save', async () => {
  let finish!: (v: Revisions) => void
  let n = 0
  const service = createActivation(async () =>
    ++n === 1
      ? new Promise<Revisions>((resolve) => {
          finish = resolve
        })
      : pending,
  )
  const first = service.refresh()
  await service.refresh(true)
  finish({ ...pending, state: 'applied' })
  await first
  expect(service.current.value?.state).toBe('pending')
})
test('restart confirmation covers only the reviewed file and process lifetime', async () => {
  let current = { ...pending, started: 100 }
  const service = createActivation(async () => current)
  await service.refresh()
  let calls = 0
  const reviewed = service.current.value!
  current = { ...current, started: 101 }
  // The dashboard polls while the original confirmation is still visible.
  await service.refresh(true)
  await service.restart(reviewed, async () => calls++)
  expect(service.issue.value).toBe('changed')
  expect(calls).toBe(0)
  await service.restart(service.current.value!, async () => {
    calls++
    current = { ...current, state: 'applied', active: pending.saved, started: 102 }
  })
  expect(calls).toBe(1)
  expect(service.current.value?.state).toBe('applied')
})

test('a trace is current only for the same service state, launch, file and active configuration', () => {
  const observed = { ...pending, started: 20 }
  expect(sameRevisions(observed, { ...observed })).toBeTrue()
  for (const change of [
    { started: 21 },
    { active: 'new' },
    { saved: 'new' },
    { state: 'stopped' as const },
  ]) {
    expect(sameRevisions(observed, { ...observed, ...change })).toBeFalse()
  }
  expect(sameRevisions(observed, undefined)).toBeFalse()
})
