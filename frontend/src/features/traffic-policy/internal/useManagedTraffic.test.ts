import { expect, spyOn, test } from 'bun:test'
import { createRenderer, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { trafficPolicyService, type ManagedSnapshot } from '../client'
import { useManagedTraffic } from './useManagedTraffic'

const renderer = createRenderer<object, object>({
  patchProp() {},
  insert() {},
  remove() {},
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText() {},
  setElementText() {},
  parentNode: () => null,
  nextSibling: () => null,
})

const path = '/dashboard/route/policies'
async function withEditor(
  run: (
    editor: ReturnType<typeof useManagedTraffic>,
    router: ReturnType<typeof createRouter>,
    latest: ManagedSnapshot,
  ) => Promise<void>,
) {
  const initial: ManagedSnapshot = {
    revision: 'r1',
    policies: [],
    outbounds: ['direct'],
    groups: [],
    servers: [],
    rule_sets: [],
    route_rules: [],
    dns_rules: [],
    set_kinds: {},
    ip_only_sets: [],
    dns_default: { source: 'local', tag: 'local', type: 'local' },
  }
  const latest = { ...initial, revision: 'r2', rule_sets: ['new'], set_kinds: { new: 'domain' } }
  const list = spyOn(trafficPolicyService, 'list')
    .mockResolvedValueOnce(initial)
    .mockResolvedValue(latest)
  const plan = spyOn(trafficPolicyService, 'plan').mockImplementation(async (command) => ({
    revision: command.revision!,
    command,
    before: {},
    after: {},
    affected: [],
  }))
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path, component: {} }] })
  let editor!: ReturnType<typeof useManagedTraffic>
  const app = renderer.createApp({
    setup() {
      editor = useManagedTraffic()
      return () => null
    },
  })
  try {
    await router.push(path)
    app.use(router)
    app.use(
      createI18n({
        legacy: false,
        locale: 'en',
        messages: {
          en: {
            managed: {
              ux: { conflict: 'conflict' },
              guide: { setChanged: 'review DNS', reloaded: 'reloaded' },
            },
          },
        },
      }),
    )
    app.mount({})
    await nextTick()
    await nextTick()
    expect(editor.reading.value).toBe(false)
    expect(editor.snapshot.value?.revision).toBe('r1')
    await run(editor, router, latest)
  } finally {
    app.unmount()
    list.mockRestore()
    plan.mockRestore()
  }
}

test('dismissing a queued handoff still lets the open policy preview against the added set', async () => {
  await withEditor(async (editor, router) => {
    editor.openPolicy()
    editor.policy.value!.name = 'Unfinished'
    editor.conditions.value[0]!.value = 'draft.example'
    await router.push({ path, query: { rule_set: 'new' } })
    await nextTick()
    expect(editor.pending.value?.tag).toBe('new')
    editor.dismiss()
    await nextTick()
    expect(editor.pending.value).toBeUndefined()
    await editor.previewPolicy()
    const command = editor.plan.value?.command
    expect(command?.revision).toBe('r2')
    expect(command?.policy?.name).toBe('Unfinished')
    expect(command?.policy?.conditions).toEqual([
      { kind: 'domain_suffix', values: ['draft.example'] },
    ])
    expect(editor.snapshot.value?.rule_sets).toEqual(['new'])
    expect(editor.error.value).toBe('')
  })
})

test('ordinary drafts refuse a revision that also changed routing rules', async () => {
  await withEditor(async (editor, _, latest) => {
    editor.openPolicy()
    editor.policy.value!.name = 'Unfinished'
    latest.route_rules = [{ action: 'reject' }]
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value).toBeNull()
    expect(editor.error.value).toBe('conflict')
    expect(editor.snapshot.value?.revision).toBe('r1')
    expect(editor.policy.value?.name).toBe('Unfinished')
  })
})

test('an IP-only handoff sends the observed classification with its preview', async () => {
  await withEditor(async (editor, router, latest) => {
    latest.set_kinds = { new: 'ip' }
    latest.ip_only_sets = ['new']
    await router.push({ path, query: { rule_set: 'new' } })
    await router.isReady()
    await nextTick()
    if (editor.pending.value) await editor.resume()
    await nextTick()
    expect(editor.handoff.value?.decision).toBe('ip')
    editor.policy.value!.outbound = 'direct'
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value?.command.expected_set_kinds).toEqual({ new: 'ip' })
  })
})

test('ordinary policy preview stops for a changed file, keeps the draft and checks the new kind on retry', async () => {
  await withEditor(async (editor, _, latest) => {
    editor.snapshot.value = { ...latest, ip_only_sets: ['new'], set_kinds: { new: 'ip' } }
    editor.openPolicy()
    editor.policy.value!.name = 'Draft'
    editor.conditions.value = [{ kind: 'rule_set', value: 'new' }]
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value).toBeNull()
    expect(editor.error.value).toBe('review DNS')
    expect(editor.snapshot.value?.set_kinds?.new).toBe('domain')
    expect(editor.policy.value?.name).toBe('Draft')
    editor.dnsChoice.value = 'server:local'
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value?.command.expected_set_kinds).toEqual({ new: 'domain' })
    expect(editor.plan.value?.command.policy?.dns_server).toBe('local')
  })
})

test('a handoff also checks the rule sets already in the target policy', async () => {
  await withEditor(async (editor, router, latest) => {
    latest.rule_sets.push('old')
    latest.set_kinds = { new: 'domain', old: 'ip' }
    latest.ip_only_sets = ['old']
    latest.policies.push({
      id: 'existing',
      status: 'synced',
      name: 'Route',
      group_id: '',
      mode: 'or',
      outbound: 'direct',
      route_index: 0,
      dns_index: 0,
      conditions: [{ kind: 'rule_set', values: ['old'] }],
    })
    await router.push({ path, query: { rule_set: 'new', policy: 'existing' } })
    await nextTick()
    if (editor.pending.value) await editor.resume()
    await nextTick()
    editor.handoff.value!.decision = 'fallback'
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value?.command.expected_set_kinds).toEqual({ old: 'ip', new: 'domain' })
  })
})

test('reviewing conflicts keeps the old baseline until the user chooses to reload', async () => {
  await withEditor(async (editor, _, latest) => {
    editor.openPolicy()
    editor.policy.value!.name = 'New independent policy'
    editor.conditions.value[0]!.value = 'held.example'
    latest.route_rules = [{ action: 'reject' }]
    await nextTick()
    await editor.previewPolicy()
    await editor.refresh()
    expect(editor.sections.value).toContain('route')
    expect(editor.snapshot.value?.revision).toBe('r1')
    await editor.refresh()
    await nextTick()
    expect(editor.snapshot.value?.revision).toBe('r2')
    expect(editor.conditions.value[0]?.value).toBe('held.example')
    expect(editor.policy.value?.name).toBe('New independent policy')
    expect(editor.plan.value).toBeNull()
    await editor.previewPolicy()
    expect(editor.plan.value?.command.revision).toBe('r2')
  })
})

test('handoff invalidates the old fallback after a resolver change', async () => {
  await withEditor(async (editor, router, latest) => {
    await router.push({ path, query: { rule_set: 'new' } })
    await nextTick()
    if (editor.pending.value) await editor.resume()
    await nextTick()
    editor.policy.value!.outbound = 'direct'
    await nextTick()
    editor.handoff.value!.decision = 'fallback'
    await nextTick()
    const original = editor.snapshot.value!
    editor.snapshot.value = {
      ...original,
      revision: 'r0',
      dns_default: { source: 'first', tag: 'before', type: 'local' },
    }
    await nextTick()
    editor.handoff.value!.decision = 'fallback'
    await nextTick()
    await editor.previewPolicy()
    expect(editor.plan.value).toBeNull()
    await editor.refresh()
    expect(editor.sections.value).toContain('dns')
    await editor.refresh()
    await nextTick()
    expect(editor.snapshot.value!.revision).toBe(latest.revision)
    expect(String(editor.handoff.value?.decision)).toBe('')
    expect(editor.policy.value?.outbound).toBe('direct')
  })
})

test('the old list cannot start an edit while a manual refresh replaces its baseline', async () => {
  await withEditor(async (editor, _, latest) => {
    let finish!: (value: ManagedSnapshot) => void
    spyOn(trafficPolicyService, 'list').mockImplementationOnce(
      () =>
        new Promise<ManagedSnapshot>((resolve) => {
          finish = resolve
        }),
    )
    const refreshing = editor.refresh()
    editor.openPolicy()
    editor.openGroup(new Event('click'))
    expect(editor.policy.value).toBeNull()
    expect(editor.groupDraft.value).toBeUndefined()
    finish(latest)
    await refreshing
    expect(editor.snapshot.value?.revision).toBe('r2')
    expect(editor.busy.value).toBe(false)
  })
})

test('manual refresh never moves the baseline under an inline DNS group draft', async () => {
  await withEditor(async (editor) => {
    editor.inlineGroupId.value = 'group-id'
    await editor.refresh()
    expect(editor.snapshot.value?.revision).toBe('r1')
  })
})

test('classification changes in an existing set require fresh DNS consent even at the same revision', async () => {
  await withEditor(async (editor, router, latest) => {
    latest.rule_sets.push('prior')
    latest.set_kinds = { new: 'domain', prior: 'domain' }
    latest.policies.push({
      id: 'target',
      status: 'synced',
      name: 'Policy',
      dns_server: 'dedicated',
      group_id: '',
      mode: 'or',
      outbound: 'direct',
      route_index: 0,
      dns_index: 0,
      conditions: [
        { kind: 'domain', values: ['example.test'] },
        { kind: 'rule_set', values: ['prior'] },
      ],
    })
    await router.push({ path, query: { rule_set: 'new', policy: 'target' } })
    await nextTick()
    if (editor.pending.value) await editor.resume()
    await nextTick()
    editor.snapshot.value = {
      ...latest,
      ip_only_sets: ['prior'],
      set_kinds: { new: 'domain', prior: 'ip' },
    }
    await nextTick()
    expect(editor.handoff.value?.decision).toBe('inherit')
    await editor.previewPolicy()
    expect(editor.plan.value).toBeNull()
    await editor.refresh()
    expect(editor.sections.value).toContain('sets')
    await editor.refresh()
    expect(editor.handoff.value?.decision).toBe('')
  })
})
