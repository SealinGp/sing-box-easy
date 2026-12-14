import { expect, test } from 'bun:test'
import { effectScope, nextTick, reactive, ref } from 'vue'
import { useEditorSessions } from '../../../shared/ui/editor/useEditorSessions'
import { taggedRecords } from '../../../shared/ui/editor/records'
import { applyClient, ruleSetPayload } from '../../../shared/config/downloads/model'
import {
  clientMode,
  initializeClient,
  projectRuleSet,
  trackRuleSet,
  type RuleSetSession,
} from './ruleSetSession'

function editor() {
  const scope = effectScope()
  const empty = { tag: '', type: 'remote', format: 'source' }
  const existing = { ...empty, tag: 'A', http_client: 'existing' }
  const draft = ref<RuleSetSession>({ rule: { ...empty }, client: {} })
  const props = reactive({
    visible: true,
    activeId: undefined as string | undefined,
    items: taggedRecords([existing], () => {}),
    track: (value: RuleSetSession) => trackRuleSet(value, draft.value.client.initial),
    project: (value: RuleSetSession) =>
      projectRuleSet(value, props.activeId ? existing : undefined, draft.value.client.initial),
  })
  const state = scope.run(() => useEditorSessions(props, draft))!
  async function open(id?: string) {
    if (props.visible) state.remember()
    props.activeId = id
    draft.value = { rule: { ...(id ? existing : empty) }, client: {} }
    props.visible = true
    await nextTick()
  }
  async function collapse() {
    state.remember()
    props.visible = false
    await nextTick()
  }
  return { state, draft, open, collapse, existing, stop: () => scope.stop() }
}

test('initializing a new download client and resetting to its original defaults are clean', () => {
  for (const hasDefault of [true, false]) {
    const { state, draft, stop } = editor()
    initializeClient(draft.value, hasDefault)
    expect(state.pending.value).toBe(false)
    expect(state.changes.value).toEqual([])
    expect(clientMode(draft.value.rule)).toBe(hasDefault ? 'default' : 'inline')
    expect(state.preview.value).toEqual(ruleSetPayload(draft.value.rule))
    draft.value.rule.tag = 'edited'
    expect(state.dirty.value).toBe(true)
    state.reset()
    initializeClient(draft.value, hasDefault)
    expect(state.pending.value).toBe(false)
    expect(clientMode(draft.value.rule)).toBe(hasDefault ? 'default' : 'inline')
    stop()
  }
})

test('an explicit default survives navigation, collapse and repeated option loads without adding http_client', async () => {
  const { state, draft, open, collapse, stop } = editor()
  initializeClient(draft.value, false)
  const rule = draft.value.rule
  applyClient(rule, rule, 'default', '', '')
  expect(state.dirty.value).toBe(true)
  expect(state.changes.value.map((change) => change.key)).toEqual(['http_client'])
  rule.tag = 'remote-set'
  rule.url = 'https://example.org/rules.json'
  await open('A')
  expect(state.marked()).toBe(true)
  await open()
  initializeClient(draft.value, false)
  expect(clientMode(draft.value.rule)).toBe('default')
  await collapse()
  await open()
  initializeClient(draft.value, false)
  expect(clientMode(draft.value.rule)).toBe('default')
  const payload = ruleSetPayload(draft.value.rule)
  expect(payload).toEqual({
    tag: 'remote-set',
    type: 'remote',
    format: 'source',
    url: 'https://example.org/rules.json',
  })
  expect(state.preview.value).toEqual(payload)
  stop()
})

test('a nested client draft belongs to its parent, never to the rule-set preview or request', async () => {
  const { state, draft, open, collapse, existing, stop } = editor()
  await open('A')
  const child = { name: 'new-client', detour: 'via-proxy' }
  draft.value.client.creating = { ...child }
  expect(state.dirty.value).toBe(true)
  expect(state.changes.value).toEqual([])
  expect(state.preview.value).toEqual(existing)
  await open()
  expect(draft.value.client.creating).toBeUndefined()
  expect(state.marked('A')).toBe(true)
  await open('A')
  expect(draft.value.client.creating).toEqual(child)
  await collapse()
  expect(state.pending.value).toBe(true)
  await open('A')
  expect(draft.value.client.creating).toEqual(child)
  expect(ruleSetPayload(draft.value.rule, existing)).toEqual(existing)
  delete draft.value.client.creating
  expect(state.pending.value).toBe(false)
  draft.value.rule.tag = 'renamed'
  draft.value.client.creating = { ...child }
  delete draft.value.client.creating
  expect(state.dirty.value).toBe(true)
  expect(draft.value.rule.tag).toBe('renamed')
  draft.value.client.creating = { ...child }
  state.reset()
  expect(state.pending.value).toBe(false)
  expect(draft.value.client.creating).toBeUndefined()
  expect(draft.value.rule).toEqual(existing)
  stop()
})

test('hidden local fields survive a remote draft collapse and stay out of the request and diff', async () => {
  const { state, draft, open, collapse, existing, stop } = editor()
  await open('A')
  draft.value.rule.type = 'local'
  draft.value.rule.path = '/tmp/custom.srs'
  draft.value.rule.type = 'remote'
  expect(state.dirty.value).toBe(true)
  expect(state.preview.value).toEqual(existing)
  expect(state.changes.value).toEqual([])
  await collapse()
  await open('A')
  expect(ruleSetPayload(draft.value.rule, existing)).toEqual(existing)
  draft.value.rule.type = 'local'
  expect(draft.value.rule.path).toBe('/tmp/custom.srs')
  expect(state.preview.value).not.toHaveProperty('http_client')
  state.reset()
  expect(state.pending.value).toBe(false)
  expect(draft.value.rule.path).toBeUndefined()
  stop()
})
