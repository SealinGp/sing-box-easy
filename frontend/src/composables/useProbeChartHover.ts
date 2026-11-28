import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProbePoint } from '../types/subprobe'
import { formatLatency, type layoutProbeChart, type PlacedPoint } from '../utils/probeChart'

/** Shared pointer, keyboard, and tooltip state for the two chart panels. */
export function useProbeChartHover(
  props: { points: ProbePoint[]; loading?: boolean },
  availabilityLayout: ComputedRef<ReturnType<typeof layoutProbeChart>>,
  width: number,
) {
  const { t, locale } = useI18n()
  const hovered = ref<PlacedPoint | null>(null)
  const cursor = ref({ x: 0, y: 0 })
  const keyboardHover = ref(false)
  let leaveTimer: ReturnType<typeof setTimeout> | undefined
  let overTooltip = false
  function cancelLeave() {
    clearTimeout(leaveTimer)
  }
  function clearHover() {
    cancelLeave()
    overTooltip = false
    hovered.value = null
    keyboardHover.value = false
  }
  function scheduleLeave() {
    cancelLeave()
    if (!overTooltip) leaveTimer = setTimeout(clearHover, 600)
  }
  function tooltipHover(hovering: boolean) {
    overTooltip = hovering
    hovering ? cancelLeave() : scheduleLeave()
  }
  onBeforeUnmount(cancelLeave)
  watch(
    () => [props.points, props.loading],
    () => {
      if (props.loading) {
        clearHover()
        return
      }
      const previous = hovered.value?.point
      if (!previous) return
      const sameSample = (point: ProbePoint) =>
        point.at === previous.at &&
        point.source === previous.source &&
        point.avg_ms === previous.avg_ms &&
        point.min_ms === previous.min_ms &&
        point.max_ms === previous.max_ms &&
        point.total === previous.total &&
        point.reachable === previous.reachable
      const replacement = availabilityLayout.value.availability.segments
        .flatMap((segment) => segment.points)
        .find((dot) => sameSample(dot.point))
      if (replacement) hovered.value = replacement
      else clearHover()
    },
  )

  const failedPoints = computed(() =>
    availabilityLayout.value.availability.segments
      .flatMap((segment) => segment.points)
      .filter((dot) => dot.point.reachable === 0),
  )

  function sampleLabel(dot: PlacedPoint) {
    const value = dot.point.reachable > 0 ? formatLatency(dot.point.avg_ms) : t('proxies.noResult')
    return `${new Date(dot.point.at).toLocaleString(locale.value)} · ${value}`
  }

  function focusPoint(event: FocusEvent, dot: PlacedPoint) {
    cancelLeave()
    const box = (event.currentTarget as SVGElement).getBoundingClientRect()
    cursor.value = { x: box.left + box.width / 2, y: box.top }
    keyboardHover.value = true
    hovered.value = dot
  }

  function onPointerMove(event: PointerEvent) {
    cancelLeave()
    keyboardHover.value = false
    const layout = availabilityLayout.value
    if (layout.isEmpty) return

    const target = event.currentTarget as SVGSVGElement
    const rect = target.getBoundingClientRect()
    if (rect.width === 0) return
    // The SVG is scaled by CSS, so client pixels must be converted back into
    // viewBox units before they can be compared with laid-out coordinates.
    const x = ((event.clientX - rect.left) / rect.width) * width

    let nearest: PlacedPoint | null = null
    let bestDistance = Infinity
    for (const segment of layout.availability.segments) {
      for (const placed of segment.points) {
        const distance = Math.abs(placed.x - x)
        if (distance < bestDistance) {
          bestDistance = distance
          nearest = placed
        }
      }
    }
    // Keep a sample's bubble stationary so the pointer can move into it.
    if (hovered.value !== nearest) cursor.value = { x: event.clientX, y: event.clientY }
    hovered.value = nearest
  }

  /** The latency point matching the hovered moment, if that run had one. */
  const hoveredLatency = computed(() => {
    const target = hovered.value
    if (!target) return null
    for (const segment of availabilityLayout.value.latency.segments) {
      for (const placed of segment.points) {
        if (placed.point.at === target.point.at) return placed
      }
    }
    return null
  })

  const hoveredTime = computed(() => {
    const target = hovered.value
    if (!target) return ''
    return new Date(target.point.at).toLocaleString(locale.value)
  })

  return {
    hovered,
    cursor,
    keyboardHover,
    clearHover,
    scheduleLeave,
    tooltipHover,
    failedPoints,
    sampleLabel,
    focusPoint,
    onPointerMove,
    hoveredLatency,
    hoveredTime,
  }
}
