import { computed, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { changedFields, type EditorRecord } from './records'

interface Snapshot {
  source: string
  baseline: string
  draft: string
}

export function useEditorSessions<T extends object>(
  props: { visible: boolean; activeId?: string; items?: EditorRecord[] },
  draft: Ref<T>,
) {
  const held = reactive(new Map<string, Snapshot>())
  const identity = computed(() =>
    props.activeId === undefined ? 'create' : 'edit:' + props.activeId,
  )
  const current = computed(() => props.items?.find((item) => item.id === props.activeId))
  const source = computed(() => JSON.stringify(current.value?.source ?? null))
  const initialSource = ref('')
  const baseline = shallowRef('{}')
  const signature = computed(() => JSON.stringify(draft.value))
  const changes = computed(() => changedFields(JSON.parse(baseline.value), draft.value))
  const dirty = computed(() => props.visible && changes.value.length > 0)
  const stale = computed(() => props.visible && initialSource.value !== source.value)
  const generation = ref(0)

  watch(
    [() => props.visible, identity],
    ([visible, key]) => {
      if (!visible) return
      generation.value++
      const cached = held.get(key)
      initialSource.value = cached?.source ?? source.value
      baseline.value = cached?.baseline ?? signature.value
      if (cached) {
        held.delete(key)
        draft.value = JSON.parse(cached.draft)
      }
    },
    { immediate: true },
  )

  function remember() {
    if (!dirty.value) return
    held.set(identity.value, {
      source: initialSource.value,
      baseline: baseline.value,
      draft: signature.value,
    })
  }
  function reset() {
    draft.value = JSON.parse(baseline.value)
    generation.value++
  }
  function marked(id?: string) {
    if (id === props.activeId) return dirty.value
    return held.has(id === undefined ? 'create' : 'edit:' + id)
  }
  const pending = computed(() => held.size > 0 || dirty.value)
  return { generation, current, dirty, pending, marked, changes, stale, remember, reset }
}
