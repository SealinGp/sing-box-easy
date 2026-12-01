import { computed, nextTick, onScopeDispose, watch, type Ref } from 'vue'
import type { RuntimeGroup, RuntimeMember } from '../types/runtime'
import type { MemberSort } from '../utils/proxyGroups'

/** Keep previous selections in their displayed order when the quality selector promotes a node. */
export function useQualitySwitchMotion(
  grid: Ref<HTMLElement | undefined>,
  props: { group: RuntimeGroup; members: RuntimeMember[]; open: boolean; memberSort?: MemberSort },
) {
  const auto = computed(() => Boolean(props.group.auto_selection?.enabled))
  const recent = computed<string[]>((previous) => {
    const current = props.group.now
    if (!auto.value || !current) return []
    const names = new Set(props.group.members.map((member) => member.name))
    return [current, ...(previous ?? []).filter((name) => name !== current && names.has(name))]
  })
  const members = computed(() => {
    if (!auto.value || (props.memberSort && props.memberSort !== 'default')) return props.members
    const rank = new Map(recent.value.map((name, index) => [name, index]))
    return [...props.members].sort(
      (a, b) => (rank.get(a.name) ?? rank.size) - (rank.get(b.name) ?? rank.size),
    )
  })

  // Only measure on a real switch. A normal polling refresh or a search has no move animation.
  const animations = new Set<Animation>()
  function stop() {
    for (const animation of animations) animation.cancel()
    animations.clear()
  }
  watch(
    [() => props.group.now, auto, () => props.open],
    async ([now, enabled, open], [before, wasEnabled, wasOpen], onCleanup) => {
      const el = grid.value
      if (
        !el ||
        !before ||
        !now ||
        now === before ||
        !open ||
        !wasOpen ||
        !enabled ||
        !wasEnabled
      ) {
        stop()
        return
      }
      const preference = matchMedia('(prefers-reduced-motion: reduce)')
      if (document.hidden || preference.matches || (el.checkVisibility && !el.checkVisibility())) {
        stop()
        return
      }
      const viewport = el.getBoundingClientRect()
      if (viewport.bottom <= 0 || viewport.top >= innerHeight) return
      const cards = Array.from(el.querySelectorAll<HTMLElement>(':scope > [data-member]'))
      if (!cards.some((card) => card.dataset.member === now)) return
      const positions = cards.map((card) => card.getBoundingClientRect())
      stop()
      let stale = false
      onCleanup(() => {
        stale = true
      })
      await nextTick()
      if (stale || preference.matches) return
      const frames = cards.map((card, index) => {
        const from = positions[index]!
        const to = card.getBoundingClientRect()
        if (
          Math.max(from.bottom, to.bottom) < viewport.top ||
          Math.min(from.top, to.top) > viewport.bottom
        )
          return
        const x = from.left - to.left
        const y = from.top - to.top
        if (x || y) return { card, x, y }
      })
      const style = getComputedStyle(el)
      const duration = parseFloat(style.getPropertyValue('--motion-panel'))
      const easing = style.getPropertyValue('--motion-enter').trim()
      for (const frame of frames) {
        if (!frame) continue
        const { card, x, y } = frame
        const animation = card.animate(
          [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }],
          { duration, easing },
        )
        animations.add(animation)
        animation.onfinish = () => animations.delete(animation)
      }
    },
  )
  onScopeDispose(stop)
  return members
}
