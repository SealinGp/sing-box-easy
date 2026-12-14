import { nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useInterfaceMotion } from '../useInterfaceMotion'
import { responseMs, sampleSpring, type SpringState } from './spring'
type Layout = 'split' | 'wide' | 'audit'

function atRest(open: boolean): SpringState {
  return { position: open ? 1 : 0, velocity: 0 }
}

function panelFrame(progress: number, wide: boolean, narrow: boolean): Keyframe {
  const remaining = 1 - progress
  // A phone-sized sheet covers dense list text. Keep it opaque throughout.
  if (narrow) return { transform: `translateY(${remaining * 100}%)` }
  const transform = wide
    ? `translateY(${remaining * 24}px) scale(${1 - remaining * 0.045})`
    : `translateX(${remaining * 56}px)`
  return { transform, opacity: Math.min(1, progress * (wide ? 2.1 : 1.12)) }
}

export function useEditorMotion(
  open: Readonly<Ref<boolean>>,
  mode: Readonly<Ref<Layout>> = ref('split' as const),
  compactQuery = '(width < 80rem)',
) {
  const panel = ref<HTMLElement>()
  const shade = ref<HTMLElement>()
  // During exit the list is already interactive, but the editor is still painted.
  const present = ref(false)
  const enabled = useInterfaceMotion()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const narrow = matchMedia(compactQuery)
  const compact = ref(narrow.matches)
  let revision = 0
  let running:
    | { panel: Animation; shade?: Animation; sample: (elapsed: number) => SpringState }
    | undefined

  function stop() {
    const current = running
    running = undefined
    if (!current) return
    const frame = current.sample(Number(current.panel.currentTime ?? 0))
    current.panel.cancel()
    current.shade?.cancel()
    return frame
  }

  function settle() {
    compact.value = narrow.matches
    revision++
    stop()
    present.value = open.value && mode.value !== 'audit'
  }

  async function move([opening, layout]: [boolean, Layout], previous: [boolean?, Layout?]) {
    const sameSheet = compact.value && previous[0] && opening && previous[1] !== 'audit'
    if (
      !enabled ||
      reduced.matches ||
      sameSheet ||
      layout === 'audit' ||
      (!opening && !present.value)
    ) {
      settle()
      return
    }
    const id = ++revision
    const interrupted = stop()
    // Keep one editor instance, including the draft and any expanded sections.
    present.value = true
    await nextTick()
    const surface = panel.value
    if (id !== revision || !surface) return

    const wide = layout === 'wide'
    const mobile = narrow.matches
    const switched = previous[1] !== layout
    const from = switched ? atRest(false) : (interrupted ?? atRest(!opening))
    const target = atRest(opening)
    const tokens = getComputedStyle(surface)
    const response = responseMs(
      tokens.getPropertyValue(opening ? '--motion-page' : '--motion-panel'),
      opening ? 260 : 220,
    )
    const duration = response * 1.25
    const sample = (elapsed: number) =>
      elapsed >= duration ? target : sampleSpring(from, target.position, response, elapsed)
    // Let the compositor interpolate the spring between samples. No per-frame
    // layout work, and an interrupted animation resumes at its current time.
    const count = Math.ceil(duration / 10)
    const progress = Array.from(
      { length: count + 1 },
      (_, i) => sample((duration * i) / count).position,
    )
    const timing: KeyframeAnimationOptions = { duration, fill: 'both' }
    const motion = surface.animate(
      progress.map((value) => panelFrame(value, wide, mobile)),
      timing,
    )
    running = { panel: motion, sample }
    if (shade.value) {
      running.shade = shade.value.animate(
        progress.map((opacity) => ({ opacity })),
        timing,
      )
    }
    try {
      await motion.finished
    } catch {
      // Retargeting, reduced motion or teardown cancels the previous finish.
      return
    }
    if (id === revision) settle()
  }

  watch([open, mode], move, { immediate: true })
  reduced.addEventListener('change', settle)
  narrow.addEventListener('change', settle)
  onBeforeUnmount(() => {
    revision++
    stop()
    reduced.removeEventListener('change', settle)
    narrow.removeEventListener('change', settle)
  })
  return { panel, shade, present, compact }
}
