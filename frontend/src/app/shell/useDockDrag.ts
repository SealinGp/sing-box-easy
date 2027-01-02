import { ref } from 'vue'

// Keep a tap as a native link click. Only commit a horizontal drag on release.
export function useDockDrag() {
  const position = ref<number | null>(null)
  const dragging = ref(false)
  let start: { pointer: number; x: number; index: number; bounds: DOMRect } | undefined
  let suppressClick = false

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
    position.value = index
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
    suppressClick = dragging.value || outside
    const target = dragging.value && !outside ? Math.floor(x / width) : undefined
    cancel(event)
    return target
  }

  function guardClick(event: MouseEvent) {
    if (suppressClick && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    suppressClick = false
  }

  return { position, dragging, press, move, release, cancel, guardClick }
}
