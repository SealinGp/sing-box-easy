import { computed, shallowRef, watch } from 'vue'
import type { TrackedConnection } from '../utils/connectionsTable'

/** Each grid has one full-width detail panel. Switch its row after collapse. */
export function useConnectionDetail(getSelected: () => TrackedConnection | undefined) {
  const selected = computed(getSelected)
  const detail = shallowRef<TrackedConnection>()
  watch(
    selected,
    (row) => {
      if (!detail.value || row?.id === detail.value.id) detail.value = row
    },
    { immediate: true },
  )
  const open = computed(() => Boolean(detail.value && detail.value.id === selected.value?.id))

  function collapsed() {
    detail.value = selected.value
  }

  return { detail, open, collapsed }
}
