import { computed, ref } from 'vue'

// Touch and drag commit on release. Mouse clicks and keyboard activation
// keep RouterLink's native click handling.
export function useDockDrag() {
  const position = ref<number | null>(null)
  const dragging = ref(false)
  const pending = ref<number | null>(null)
  const preview = computed(() => position.value ?? pending.value)
  let activation = 0
  let start: { pointer: number; x: number; index: number; bounds: DOMRect } | undefined
  let suppressClick = false

  // A slow route or an older cancelled push must not move the pill back
  // underneath a newer selection. Only the latest navigation hands off to route.
  async function activate(index: number, navigation: Promise<unknown>) {
    const id = ++activation
    pending.value = index
    try {
      await navigation
    } finally {
      if (id === activation) pending.value = null
    }
  }

  function press(event: PointerEvent, index: number) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    const link = event.currentTarget as HTMLElement
    suppressClick = false
    link.setPointerCapture(event.pointerId)
    start = {
      pointer: event.pointerId,
      x: event.clientX,
      index,
      bounds: link.getBoundingClientRect(),
    }
    if (event.pointerType === 'touch') position.value = index
  }

  function move(event: PointerEvent, count: number) {
    if (!start || start.pointer !== event.pointerId) return
    const delta = event.clientX - start.x
    if (!dragging.value && Math.abs(delta) < 6) return
    dragging.value = true
    const { left, width } = start.bounds
    position.value = Math.min(
      count - 1,
      Math.max(0, start.index + (event.clientX - left) / width - 0.5),
    )
  }

  function cancel(event: PointerEvent) {
    if (start?.pointer !== event.pointerId) return
    start = undefined
    dragging.value = false
    position.value = null
  }

  function release(event: PointerEvent, count: number) {
    if (!start || start.pointer !== event.pointerId) return
    move(event, count)
    const { top, bottom, left, width } = start.bounds
    const x = event.clientX - left + start.index * width
    const outside =
      event.clientY < top - 8 || event.clientY > bottom + 8 || x < 0 || x >= count * width
    // Safari can paint the old route between pointerup and click, or omit
    // the click altogether. Commit now and consume only the compatibility click.
    const commit = dragging.value || event.pointerType === 'touch'
    suppressClick = commit || outside
    const target = dragging.value ? Math.floor(x / width) : start.index
    cancel(event)
    if (commit && !outside) return target
  }

  function guardClick(event: MouseEvent) {
    if (suppressClick && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    suppressClick = false
  }

  return { position, preview, activate, dragging, press, move, release, cancel, guardClick }
}
