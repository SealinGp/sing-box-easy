import { describe, expect, test } from 'bun:test'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useEditorSessions } from './useEditorSessions'
import { changedFields, previewJSON, ruleRecords, taggedRecords } from './records'

function sessions() {
  const scope = effectScope()
  const props = reactive({
    visible: false,
    activeId: undefined as string | undefined,
    items: taggedRecords(
      [
        { tag: 'A', port: 1 },
        { tag: 'B', port: 2 },
      ],
      () => {},
    ),
  })
  const draft = ref({ tag: '', port: 0 })
  const state = scope.run(() => useEditorSessions(props, draft))!
  async function open(id?: string) {
    props.activeId = id
    draft.value = { tag: id ?? '', port: id === 'A' ? 1 : id === 'B' ? 2 : 0 }
    props.visible = true
    await nextTick()
  }
  return { props, draft, state, open, stop: () => scope.stop() }
}

describe('split editor drafts', () => {
  test('switching and collapsing keep independent new and existing drafts', async () => {
    const { props, draft, state, open, stop } = sessions()
    await open('A')
    expect(state.pending.value).toBe(false)
    draft.value = { port: 1, tag: 'A' }
    expect(state.dirty.value).toBe(false)
    draft.value.port = 44
    state.remember()
    await open('B')
    expect(state.dirty.value).toBe(false)
    expect(state.marked('A')).toBe(true)
    expect(state.marked('B')).toBe(false)
    await open()
    draft.value.tag = 'C'
    state.remember()
    props.visible = false
    await nextTick()
    expect(state.pending.value).toBe(true)
    await open('A')
    expect(draft.value.port).toBe(44)
    expect(state.changes.value).toEqual([{ key: 'port', before: '1', after: '44' }])
    expect(state.marked()).toBe(true)
    state.reset()
    expect(draft.value.port).toBe(1)
    expect(state.pending.value).toBe(true)
    await open()
    expect(draft.value.tag).toBe('C')
    // Explicit cancel and completed saves both close without remembering.
    props.visible = false
    await nextTick()
    expect(state.pending.value).toBe(false)
    await open()
    expect(draft.value.tag).toBe('')
    stop()
  })
  test('stops writes when a source was replaced or disappeared while editing', async () => {
    const { props, draft, state, open, stop } = sessions()
    await open('A')
    draft.value.port = 40
    state.remember()
    await open('B')
    props.items[0]!.source = { tag: 'A', port: 41 }
    expect(state.stale.value).toBe(false)
    await open('A')
    expect(state.stale.value).toBe(true)
    expect(draft.value.port).toBe(40)
    props.visible = false
    await nextTick()
    await open('A')
    expect(state.stale.value).toBe(false)
    props.items.splice(0, 1)
    expect(state.stale.value).toBe(true)
    stop()
  })
})

test('only single unmanaged rules can be opened and they retain their original index', () => {
  const rules = ['managed', 'evaluate', 'respond', 'native'].map((action) => ({ action }))
  let selected: number | undefined
  const records = ruleRecords(
    rules,
    [
      { index: 0, end: 1, owner: { id: 1 } },
      { index: 1, end: 3 },
      { index: 3, end: 4 },
    ],
    (rule) => rule.action,
    (index) => {
      selected = index
    },
  )
  expect(records.map((r) => r.id)).toEqual(['3'])
  records[0]!.select()
  expect(selected).toBe(3)
})
test('diff and JSON hide sensitive values inside arrays and objects without changing the draft', () => {
  const record = {
    port: 443,
    url: 'https://example.test/PRIVATE',
    uuid: 'PRIVATE',
    users: [{ password: 'PRIVATE' }],
    tls: { reality: { public_key: 'PRIVATE', short_id: 'PRIVATE' }, key: ['PRIVATE'] },
    headers: { 'X-Api-Key': 'PRIVATE' },
    auth: 'PRIVATE',
    api_key: 'PRIVATE',
    token: 'PRIVATE',
  }
  expect(previewJSON(record)).not.toContain('PRIVATE')
  expect(JSON.parse(previewJSON(record)).port).toBe(443)
  expect(JSON.stringify(changedFields({ password: 'PRIVATE' }, record))).not.toContain('PRIVATE')
  expect(record.tls.reality.short_id).toBe('PRIVATE')
  expect(changedFields({ password: 'old' }, { password: 'new' })).toHaveLength(1)
})
