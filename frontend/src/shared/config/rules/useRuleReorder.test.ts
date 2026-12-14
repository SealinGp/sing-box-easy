import { expect, test } from 'bun:test'
import { effectScope, ref, watch } from 'vue'
import { useRuleReorder } from './useRuleReorder'

test('dragging and cancelling never renumber the records used for editing', () => {
  const scope = effectScope()
  const saved = ref(['A', 'B'])
  const reorder = scope.run(() => useRuleReorder(saved, async () => {}))!
  reorder.start()
  reorder.nudge(0, 1)
  expect(reorder.rows.value).toEqual(['B', 'A'])
  expect(saved.value).toEqual(['A', 'B'])
  expect(reorder.locked.value).toBe(true)
  reorder.cancel()
  expect(reorder.rows.value).toEqual(saved.value)
  expect(reorder.locked.value).toBe(false)
  scope.stop()
})

test('editing remains locked continuously until the server order has been reloaded', async () => {
  const scope = effectScope()
  const saved = ref(['A', 'B'])
  const writes: number[][] = []
  const unlocked: string[][] = []
  let finish!: () => void
  const reloaded = new Promise<void>((resolve) => {
    finish = resolve
  })
  const reorder = scope.run(() => {
    const state = useRuleReorder(saved, async (order) => {
      writes.push(order)
      await reloaded
      saved.value = ['B', 'A', 'C']
    })
    watch(
      state.locked,
      (locked) => {
        if (!locked) unlocked.push([...saved.value])
      },
      { flush: 'sync' },
    )
    return state
  })!
  reorder.start()
  reorder.nudge(0, 1)
  const pending = reorder.save()
  expect(reorder.locked.value).toBe(true)
  expect(unlocked).toEqual([])
  expect(saved.value[0]).toBe('A')
  expect(writes).toEqual([[1, 0]])
  finish()
  await pending
  expect(unlocked).toEqual([['B', 'A', 'C']])
  expect(reorder.rows.value).toEqual(saved.value)
  scope.stop()
})

test('a failed save and reload fall back to the last verified indices', async () => {
  const scope = effectScope()
  const saved = ref(['A', 'B'])
  const reorder = scope.run(() =>
    useRuleReorder(saved, async () => {
      throw new Error('offline')
    }),
  )!
  reorder.start()
  reorder.nudge(0, 1)
  await reorder.save()
  expect(reorder.locked.value).toBe(false)
  expect(reorder.rows.value).toEqual(['A', 'B'])
  scope.stop()
})
