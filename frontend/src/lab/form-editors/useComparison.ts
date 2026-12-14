import { computed, ref, watch } from 'vue'
import { modules, samples, type Draft, type Module, type Sample } from './samples'
import { differences, output, summary, validate, visibleFields } from './draft'

export const layouts = { split: '列表分栏', wide: '居中宽窗', audit: '实测记录' } as const
export type Layout = keyof typeof layouts
export type View = 'fields' | 'code' | 'changes'
export function useComparison() {
  const params = new URLSearchParams(location.search)
  const start = params.get('mode') ?? ''
  const mode = ref<Layout>(Object.hasOwn(layouts, start) ? (start as Layout) : 'split')
  const catalog = ref(samples.map((item) => ({ ...item })))
  const selected = ref<Sample>(
    catalog.value.find((s) => s.id === params.get('id')) ?? catalog.value[0]!,
  )
  const open = ref(params.get('open') !== '0')
  const search = ref('')
  const view = ref<View>('fields')
  const lastSelection = new Map<Module, Sample>([[selected.value.module, selected.value]])
  const baseline = ref<Record<string, Draft>>(
    Object.fromEntries(samples.map((s) => [s.id, { ...s.initial }])),
  )
  const drafts = ref<Record<string, Draft>>({})
  const saved = ref(false)
  const draft = computed(
    () => drafts.value[selected.value.id] ?? baseline.value[selected.value.id]!,
  )
  const records = computed(() => catalog.value.filter((s) => s.module === selected.value.module))
  const filtered = computed(() =>
    records.value.filter((s) =>
      [s.title, s.detail, s.type]
        .join(' ')
        .toLowerCase()
        .includes(search.value.trim().toLowerCase()),
    ),
  )
  function changesFor(s: Sample) {
    const before = baseline.value[s.id]!
    return differences(s, before, drafts.value[s.id] ?? before)
  }
  const changes = computed(() => changesFor(selected.value))
  const dirty = computed(() =>
    catalog.value.filter(
      (s) => changesFor(s).length || validate(s, drafts.value[s.id] ?? baseline.value[s.id]!).size,
    ),
  )
  const issues = computed(() => validate(selected.value, draft.value))
  const fields = computed(() => visibleFields(selected.value, draft.value))
  const json = computed(() => output(selected.value, draft.value))
  const flow = computed(() => summary(selected.value, draft.value))
  function edit(key: string, value: string | boolean) {
    saved.value = false
    drafts.value[selected.value.id] = { ...draft.value, [key]: value }
  }
  function select(item: Sample) {
    if (selected.value.module !== item.module) search.value = ''
    selected.value = item
    lastSelection.set(item.module, item)
    saved.value = false
    view.value = 'fields'
    open.value = true
  }
  function switchModule(key: Module) {
    select(lastSelection.get(key) ?? catalog.value.find((s) => s.module === key)!)
  }
  function discard() {
    delete drafts.value[selected.value.id]
    view.value = 'fields'
    saved.value = false
  }
  function save() {
    if (issues.value.size || !changes.value.length) return
    const item = selected.value
    const next = draft.value
    baseline.value[item.id] = { ...next }
    if (typeof next.name === 'string') item.title = next.name
    switch (item.module) {
      case 'outbound':
      case 'server':
        item.detail = String(next.server)
        break
      case 'inbound':
        item.detail = String(next.listen)
        break
      case 'route':
      case 'dns':
        item.detail = String(next.domain_suffix).split(/[,，]/)[0]?.trim() || item.detail
        break
      case 'subscription':
        item.detail = new URL(String(next.url)).hostname
        break
      case 'ruleset':
        item.detail = next.type === 'local' ? String(next.path) : new URL(String(next.url)).pathname
        break
    }
    discard()
    saved.value = true
  }
  watch([selected, mode, open], () => {
    const url = new URL(location.href)
    url.searchParams.set('mode', mode.value)
    url.searchParams.set('id', selected.value.id)
    if (open.value) url.searchParams.delete('open')
    else url.searchParams.set('open', '0')
    history.replaceState(null, '', url)
  })
  return {
    modules,
    mode,
    selected,
    open,
    search,
    view,
    draft,
    saved,
    records,
    filtered,
    dirty,
    changes,
    issues,
    fields,
    json,
    flow,
    edit,
    select,
    switchModule,
    discard,
    save,
  }
}
