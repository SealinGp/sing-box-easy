import { computed, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { changedFields, type EditorRecord } from './records'

interface Snapshot {
  source: string
  baseline: string
  draft: string
}

function recordKey(item: EditorRecord) {
  return item.draftKey === undefined ? 'edit:' + item.id : 'rule:' + item.draftKey
}

interface EditorSessionProps<T> {
  visible: boolean
  activeId?: string
  items?: EditorRecord[]
  project?: (value: T) => object
  track?: (value: T) => object
}

export function useEditorSessions<T extends object>(props: EditorSessionProps<T>, draft: Ref<T>) {
  const held = reactive(new Map<string, Snapshot>())
  const items = computed(() => props.items && new Map(props.items.map((item) => [item.id, item])))
  const navigation = computed(() => props.items?.filter((item) => !item.hiddenFromNavigator))
  const current = computed(() =>
    props.activeId === undefined ? undefined : items.value?.get(props.activeId),
  )
  const source = computed(() => JSON.stringify(current.value?.source ?? null))
  const initialSource = ref('')
  const initialKey = ref('')
  const baseline = shallowRef(JSON.stringify(draft.value))
  const project = (value: T) => props.project?.(value) ?? value
  const preview = computed(() => project(draft.value))
  const original = computed<T>(() => JSON.parse(baseline.value))
  const changes = computed(() => changedFields(project(original.value), preview.value))
  const dirty = computed(() => {
    if (!props.visible) return false
    // A form can retain inactive fields or a nested draft that should never
    // appear in the API payload, change preview, or clipboard.
    if (props.track)
      return changedFields(props.track(original.value), props.track(draft.value)).length > 0
    return changes.value.length > 0
  })
  const stale = computed(() => props.visible && initialSource.value !== source.value)
  const generation = ref(0)

  // Sessions receive all editable records, including those outside the sidebar. An
  // undefined collection means the page is still determining ownership.
  watch(items, (records) => {
    if (!records || !held.size) return
    const keys = new Set(['create'])
    for (const item of records.values()) keys.add(recordKey(item))
    for (const key of held.keys()) {
      if (!keys.has(key)) held.delete(key)
    }
  })

  watch(
    [() => props.visible, () => props.activeId],
    ([visible, id]) => {
      if (!visible) return
      generation.value++
      const key =
        id === undefined ? 'create' : current.value ? recordKey(current.value) : 'edit:' + id
      initialKey.value = key
      const cached = held.get(key)
      initialSource.value = cached?.source ?? source.value
      baseline.value = cached?.baseline ?? JSON.stringify(draft.value)
      if (cached) {
        held.delete(key)
        draft.value = JSON.parse(cached.draft)
      }
    },
    { immediate: true },
  )

  function remember() {
    if (!dirty.value) return
    const key = initialKey.value
    // Don't resurrect a record that disappeared while its editor was open.
    if (key !== 'create' && items.value && !props.items?.some((item) => recordKey(item) === key))
      return
    held.set(key, {
      source: initialSource.value,
      baseline: baseline.value,
      draft: JSON.stringify(draft.value),
    })
  }
  function reset() {
    draft.value = JSON.parse(baseline.value)
    generation.value++
  }
  function marked(id?: string) {
    if (id === props.activeId) return dirty.value
    if (id === undefined) return held.has('create')
    const item = items.value?.get(id)
    return item ? held.has(recordKey(item)) : false
  }
  const pending = computed(() => held.size > 0 || dirty.value)
  return {
    generation,
    current,
    navigation,
    dirty,
    pending,
    marked,
    changes,
    preview,
    stale,
    remember,
    reset,
  }
}
