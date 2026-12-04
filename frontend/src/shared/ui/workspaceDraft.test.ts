import { expect, test } from 'bun:test'
import { effectScope, nextTick, ref } from 'vue'
import { useWorkspaceDraft } from './workspaceContext'

test('loading, editing, reverting, saving and reopening a draft are independent of API activity', async () => {
  const ready = ref(false)
  const draft = ref({ name: '' })
  const scope = effectScope()
  const state = scope.run(() =>
    useWorkspaceDraft(
      () => draft.value,
      () => ready.value,
    ),
  )!
  draft.value.name = 'from server'
  ready.value = true
  await nextTick()
  expect(state.dirty.value).toBe(false)
  draft.value.name = 'new'
  expect(state.dirty.value).toBe(true)
  draft.value.name = 'from server'
  expect(state.dirty.value).toBe(false)
  draft.value.name = 'submitted'
  const submitted = state.signature.value
  draft.value.name = 'edited while saving'
  state.accept(submitted)
  expect(state.dirty.value).toBe(true)
  state.accept(state.signature.value)
  expect(state.dirty.value).toBe(false)
  draft.value.name = 'discard'
  ready.value = false
  await nextTick()
  expect(state.dirty.value).toBe(false)
  ready.value = true
  await nextTick()
  expect(state.dirty.value).toBe(false)
  scope.stop()
})
