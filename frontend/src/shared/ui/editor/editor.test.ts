import { describe, expect, test } from 'bun:test'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useRuleDraftKeys } from './useRuleDraftKeys'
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

test('only single unmanaged rules appear in navigation, and native group edits can still be restored', async () => {
  const rules = ['managed', 'evaluate', 'respond', 'native'].map((action) => ({ action }))
  let selected: number | undefined
  const records = ruleRecords(
    rules,
    ['managed', 'e', 'r', 'n'],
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
  const scope = effectScope()
  const props = reactive({ items: records, visible: true, activeId: '1' })
  const draft = ref({ action: 'evaluate', timeout: '' })
  const state = scope.run(() => useEditorSessions(props, draft))!
  expect(state.navigation.value?.map((r) => r.id)).toEqual(['3'])
  state.navigation.value![0]!.select()
  expect(selected).toBe(3)
  expect(state.current.value?.source).toEqual({ action: 'evaluate' })
  draft.value.timeout = '7s'
  state.remember()
  props.visible = false
  await nextTick()
  expect(state.pending.value).toBe(true)
  draft.value = { action: 'evaluate', timeout: '' }
  props.visible = true
  await nextTick()
  expect(draft.value.timeout).toBe('7s')
  state.reset()
  expect(state.pending.value).toBe(false)
  scope.stop()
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

test('mask Hysteria passwords and relative request targets in previews, copies and both sides of a diff', () => {
  const before = { obfs: 'OLD_PASSWORD', transport: { path: '/ws?key=OLD_QUERY' } }
  const after = {
    obfs: 'NEW_PASSWORD',
    transport: { path: '/ws?key=NEW_QUERY' },
    targets: ['relative?sid=NEW_QUERY', '/file#NEW_FRAGMENT', '/file%3Fid=NEW_QUERY'],
    nested: { obfs: { type: 'salamander', password: 'NEW_PASSWORD' } },
  }
  const json = previewJSON(after)
  expect(json).not.toContain('NEW_')
  expect(JSON.parse(json).nested.obfs.type).toBe('salamander')
  const changes = changedFields(before, after)
  expect(changes.map((change) => change.key)).toContain('obfs')
  expect(JSON.stringify(changes)).not.toMatch(/(OLD|NEW)_/)
  expect(
    taggedRecords([{ tag: 'set', path: after.transport.path }], () => {})[0]?.detail,
  ).not.toContain('NEW_')
  expect(after.obfs).toBe('NEW_PASSWORD')
  expect(after.transport.path).toBe('/ws?key=NEW_QUERY')
})

test('prune deleted records without dropping other edits or new drafts', async () => {
  const { props, draft, state, open, stop } = sessions()
  await open('A')
  draft.value.port = 101
  state.remember()
  await open('B')
  draft.value.port = 102
  state.remember()
  await open()
  draft.value.tag = 'new'
  state.remember()
  props.visible = false
  await nextTick()
  props.items.splice(0, 1)
  await nextTick()
  await open('B')
  expect(draft.value.port).toBe(102)
  state.reset()
  await open()
  expect(draft.value.tag).toBe('new')
  state.reset()
  expect(state.pending.value).toBe(false)
  stop()
})

test('a deleted record cannot be restored by collapsing its stale editor', async () => {
  const { props, draft, state, open, stop } = sessions()
  await open('A')
  draft.value.port = 45
  props.items.splice(0, 1)
  expect(state.stale.value).toBe(true)
  state.remember()
  props.visible = false
  await nextTick()
  expect(state.pending.value).toBe(false)
  stop()
})

test('rule drafts survive temporary loading and follow their source when earlier rules are removed', async () => {
  const scope = effectScope()
  const rules = ref([{ action: 'A' }, { action: 'B' }])
  const identities = scope.run(() => useRuleDraftKeys(rules))!
  function records() {
    return ruleRecords(
      rules.value,
      identities.keys.value,
      rules.value.map((_, index) => ({ index, end: index + 1 })),
      (rule) => rule.action,
      () => {},
    )
  }
  const props = reactive({
    visible: false,
    activeId: '0',
    items: records() as ReturnType<typeof records> | undefined,
  })
  const draft = ref({ action: '' })
  const state = scope.run(() => useEditorSessions(props, draft))!
  for (const [index, rule] of rules.value.entries()) {
    props.activeId = String(index)
    draft.value = { ...rule }
    props.visible = true
    await nextTick()
    draft.value.action += '-draft'
    state.remember()
    props.visible = false
    await nextTick()
  }
  props.items = undefined
  await nextTick()
  expect(state.pending.value).toBe(true)
  rules.value = rules.value.slice(1)
  props.items = records()
  await nextTick()
  expect(state.marked('0')).toBe(true)
  props.activeId = '0'
  draft.value = { ...rules.value[0]! }
  props.visible = true
  await nextTick()
  expect(state.stale.value).toBe(false)
  expect(draft.value.action).toBe('B-draft')
  state.reset()
  expect(draft.value.action).toBe('B')
  expect(state.pending.value).toBe(false)
  scope.stop()
})

test('duplicate rules follow the confirmed permutation and deletion by original position', () => {
  const scope = effectScope()
  const rules = ref(['A', 'B', 'A'].map((action) => ({ action })))
  const identities = scope.run(() => useRuleDraftKeys(rules))!
  const first = identities.keys.value[0]!
  const other = identities.keys.value[1]!
  const last = identities.keys.value[2]!
  expect(first).not.toBe(last)
  identities.reordered([1, 2, 0])
  rules.value = ['B', 'A', 'A'].map((action) => ({ action }))
  expect(identities.keys.value).toEqual([other, last, first])
  identities.removed(1)
  rules.value = ['B', 'A'].map((action) => ({ action }))
  expect(identities.keys.value).toEqual([other, first])
  identities.written()
  rules.value = [{ action: 'B' }, { action: 'A' }, { action: 'A' }]
  expect(identities.keys.value[1]).toBe(first)
  identities.written(2)
  rules.value = [{ action: 'B' }, { action: 'A' }, { action: 'B' }]
  expect(identities.keys.value.slice(0, 2)).toEqual([other, first])
  scope.stop()
})

test('an ambiguous external deletion cannot transfer a duplicate draft to its sibling', () => {
  const scope = effectScope()
  const rules = ref([{ action: 'A' }, { action: 'A' }])
  const identities = scope.run(() => useRuleDraftKeys(rules))!
  const duplicates = identities.keys.value
  rules.value = [{ action: 'A' }]
  expect(duplicates).not.toContain(identities.keys.value[0])
  scope.stop()
})

test('ordinary question marks in regular expressions survive preview and diff redaction', () => {
  const before = { domain_regex: ['(?i)^example[.]org$'] }
  const after = { domain_regex: ['(?i)^sample[.]org$'] }
  expect(JSON.parse(previewJSON(after))).toEqual(after)
  expect(changedFields(before, after)).toEqual([
    {
      key: 'domain_regex',
      before: JSON.stringify(before.domain_regex),
      after: JSON.stringify(after.domain_regex),
    },
  ])
  expect(previewJSON({ path: 'relative?SECRET' })).not.toContain('SECRET')
})
