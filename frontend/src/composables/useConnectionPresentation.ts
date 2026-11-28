import { ref, watch } from 'vue'
export type ConnectionLayout = 'list' | 'cards'
export function useConnectionPresentation() {
  let initial: ConnectionLayout = 'list'
  let density = false
  try {
    initial = localStorage.getItem('sbe-connections-layout') === 'cards' ? 'cards' : 'list'
    density = localStorage.getItem('sbe-connections-card-dense') === 'true'
  } catch {
    /* View preferences are optional. */
  }
  const layout = ref<ConnectionLayout>(initial)
  const dense = ref(density)
  watch([layout, dense], ([view, compact]) => {
    try {
      localStorage.setItem('sbe-connections-layout', view)
      localStorage.setItem('sbe-connections-card-dense', String(compact))
    } catch {
      /* View preferences are optional. */
    }
  })
  return { layout, dense }
}
