import { computed, shallowRef, watch, type Ref } from 'vue'
import { useDragReorder } from '../../ui/useDragReorder'

// Index-based mutations must address the last server snapshot. Dragging only
// moves display rows. Keep editing locked until persistence AND reload finish.
export function useRuleReorder<T>(
  saved: Readonly<Ref<T[]>>,
  persist: (order: number[]) => Promise<void>,
) {
  const rows = shallowRef<T[]>([])
  const reorder = useDragReorder(rows, async (order) => {
    try {
      await persist(order)
    } finally {
      // A failed refresh must never leave tentative indices in the editor.
      rows.value = saved.value
    }
  })
  const locked = computed(() => reorder.enabled.value || reorder.saving.value)
  watch(
    saved,
    (next) => {
      rows.value = next
      reorder.syncKeys(next.length)
    },
    { immediate: true, flush: 'sync' },
  )
  return { ...reorder, rows, locked }
}
