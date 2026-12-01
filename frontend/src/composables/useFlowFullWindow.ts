import { nextTick, ref, watch } from 'vue'
import { useWorkspaceActive } from './workspaceContext'

export function useFlowFullWindow() {
  const expanded = ref(false)
  const expandButton = ref<HTMLButtonElement>()
  const workspace = useWorkspaceActive()
  watch(workspace, (active) => {
    if (!active) expanded.value = false
  })
  async function toggleExpanded() {
    expanded.value = !expanded.value
    await nextTick()
    expandButton.value?.focus({ preventScroll: true })
  }
  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !expanded.value) return
    if (
      event.target instanceof Element &&
      (event.target.closest('[role="dialog"]') !== document.querySelector('[data-full-flow]') ||
        event.target.closest('[aria-expanded="true"]')) &&
      event.target !== expandButton.value
    )
      return
    void toggleExpanded()
  }
  watch(
    expanded,
    (value, _, onCleanup) => {
      if (!value) return
      const app = document.querySelector<HTMLElement>('#app')
      const wasInert = app?.inert ?? false
      if (app) app.inert = true
      window.addEventListener('keydown', onEscape)
      onCleanup(() => {
        if (app) app.inert = wasInert
        window.removeEventListener('keydown', onEscape)
      })
    },
    { flush: 'post' },
  )
  return { expanded, expandButton, toggleExpanded }
}
