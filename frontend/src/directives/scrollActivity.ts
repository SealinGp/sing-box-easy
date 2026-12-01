import type { ObjectDirective } from 'vue'

const cleanup = new WeakMap<HTMLElement, () => void>()

/** Reveal the native thumb for wheel, touch, keyboard and scrollbar dragging. */
export const vScrollActivity: ObjectDirective<HTMLElement> = {
  mounted(element) {
    let timer: ReturnType<typeof setTimeout>
    function onScroll() {
      element.dataset.scrolling = 'true'
      clearTimeout(timer)
      timer = setTimeout(() => delete element.dataset.scrolling, 450)
    }
    element.addEventListener('scroll', onScroll, { passive: true })
    cleanup.set(element, () => {
      clearTimeout(timer)
      element.removeEventListener('scroll', onScroll)
    })
  },
  beforeUnmount(element) {
    cleanup.get(element)?.()
    cleanup.delete(element)
  },
}
