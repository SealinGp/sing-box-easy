import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useWorkspaceActive } from '../shared/ui/workspaceContext'

/** Map the full-window panel onto a viewport rectangle without remounting its map. */
function transformTo(rect: DOMRect, full: DOMRect) {
  return `translate(${rect.left - full.left}px, ${rect.top - full.top}px) scale(${rect.width / full.width}, ${rect.height / full.height})`
}

export function useFlowFullWindow() {
  const expanded = ref(false)
  const surface = ref<HTMLElement>()
  const dock = ref<HTMLElement>()
  const dockHeight = ref(0)
  const workspace = useWorkspaceActive()
  let targetExpanded = false
  let revision = 0
  let animation: Animation | undefined
  let background: HTMLElement | null = null

  function reset() {
    revision++
    animation?.cancel()
    animation = undefined
    targetExpanded = false
    expanded.value = false
  }

  function focusButton() {
    surface.value?.querySelector<HTMLElement>('[data-flow-expand]')?.focus({ preventScroll: true })
  }

  async function toggleExpanded() {
    const panel = surface.value
    if (!panel) return
    const opening = !targetExpanded
    targetExpanded = opening
    const current = ++revision
    // Sample the visible frame first so a reversal continues from the current size.
    const from = panel.getBoundingClientRect()
    animation?.cancel()
    animation = undefined
    if (!expanded.value) {
      dockHeight.value = from.height
      background =
        panel.parentElement?.closest('[data-full-flow]') ?? document.querySelector('#app')
      expanded.value = true
      await nextTick()
      if (current !== revision) return
      focusButton()
    }

    const full = panel.getBoundingClientRect()
    const to = opening ? full : dock.value?.getBoundingClientRect()
    if (
      to &&
      full.width &&
      full.height &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const style = getComputedStyle(panel)
      animation = panel.animate(
        [{ transform: transformTo(from, full) }, { transform: transformTo(to, full) }],
        {
          duration: 300,
          easing: style.getPropertyValue(opening ? '--motion-enter' : '--motion-exit').trim(),
          fill: 'both',
        },
      )
      try {
        await animation.finished
      } catch {
        // A second toggle, navigation, or teardown superseded this animation.
        return
      }
    }
    if (current !== revision) return
    animation?.cancel()
    animation = undefined
    if (!opening) {
      expanded.value = false
      await nextTick()
      if (current === revision) focusButton()
    }
  }

  function onEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || !targetExpanded || surface.value?.inert)
      return
    const target = event.target
    if (target instanceof Element && target !== document.body) {
      if (target.closest('[role="dialog"]') !== surface.value) return
      if (target.closest('[aria-expanded="true"]')) return
    }
    void toggleExpanded()
  }
  watch(workspace, (active) => {
    if (!active) reset()
  })
  watch(
    expanded,
    (value, _, onCleanup) => {
      if (!value) return
      const back = background
      const wasInert = back?.inert ?? false
      const locksPage = back === document.getElementById('app')
      const overflow = document.body.style.overflow
      if (locksPage) document.body.style.overflow = 'hidden'
      if (back) back.inert = true
      window.addEventListener('keydown', onEscape)
      onCleanup(() => {
        if (locksPage) document.body.style.overflow = overflow
        if (back) back.inert = wasInert
        window.removeEventListener('keydown', onEscape)
      })
    },
    { flush: 'post' },
  )
  onBeforeUnmount(reset)
  return { expanded, surface, dock, dockHeight, toggleExpanded }
}
