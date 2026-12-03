<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, watchPostEffect } from 'vue'
import { useRouter } from 'vue-router'
import { CheckIcon } from '@heroicons/vue/24/outline'
import { useAppUpdate } from '../composables/useAppUpdate'
import { revealCircle } from '../utils/loginReveal'
import { consumeUpdateReload, reloadUpdatedPage, viewportCenter } from '../utils/updateReload'

const router = useRouter()
const { phase, recovering } = useAppUpdate()
const restoredOrigin = consumeUpdateReload()
const awaitingPage = ref(Boolean(restoredOrigin))
let origin = restoredOrigin ?? viewportCenter
let motion: Animation | undefined
const dialog = ref<HTMLDialogElement>()
const visible = computed(() => recovering.value || awaitingPage.value)
const complete = computed(
  () => phase.value === 'done' || (restoredOrigin !== null && phase.value === 'idle'),
)
const detail = computed(() => {
  if (complete.value) return 'settings.update.progress.done'
  return phase.value === 'restarting'
    ? 'settings.update.progress.restarting'
    : 'settings.update.progress.waiting'
})

function progressOrigin() {
  const bar = document.querySelector('[data-update-progress]')?.getBoundingClientRect()
  if (!bar?.width || !bar.height) return viewportCenter
  const x = bar.left + bar.width / 2
  const y = bar.top + bar.height / 2
  if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return viewportCenter
  return { x: x / innerWidth, y: y / innerHeight }
}

function playIris(surface: HTMLDialogElement, direction: 'normal' | 'reverse') {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { from, to } = revealCircle({ x: origin.x * innerWidth, y: origin.y * innerHeight })
  const style = getComputedStyle(surface)
  return surface.animate([{ clipPath: from }, { clipPath: to }], {
    duration: Number(style.getPropertyValue('--motion-iris-ms')),
    easing: style.getPropertyValue('--motion-enter').trim(),
    direction,
    fill: direction === 'reverse' ? 'both' : 'none',
  })
}

// Keep the modal lock until the closing circle has uncovered the page.
watchPostEffect((onCleanup) => {
  const surface = dialog.value
  if (!surface) return
  if (visible.value) {
    if (!surface.open) {
      surface.showModal()
      if (!awaitingPage.value) {
        origin = progressOrigin()
        motion = playIris(surface, 'normal')
      }
    }
    return
  }
  if (!surface.open) return
  if (motion?.playState === 'running' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // A refused install can interrupt entry halfway through.
    motion.reverse()
  } else {
    motion = playIris(surface, 'reverse')
  }
  const closing = motion
  function close() {
    if (!visible.value) surface?.close()
    closing?.cancel()
  }
  if (closing) {
    void closing.finished.then(close, close)
    onCleanup(() => closing.cancel())
  } else close()
})

watch(phase, (next, _, onCleanup) => {
  if (next !== 'done') return
  // Leave the completion message visible before fetching the new bundle.
  const timer = setTimeout(() => reloadUpdatedPage(origin), 1200)
  onCleanup(() => clearTimeout(timer))
})

onMounted(async () => {
  if (!awaitingPage.value) return
  try {
    await router.isReady()
    await nextTick()
  } finally {
    awaitingPage.value = false
  }
})
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="app-update-title"
    aria-describedby="app-update-detail"
    class="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-bg-primary p-6 text-text-primary backdrop:bg-transparent open:grid open:place-items-center"
    @cancel.prevent
  >
    <div
      class="flex flex-col items-center text-center"
      role="status"
      aria-atomic="true"
    >
      <div class="relative mb-5 grid size-16 place-items-center">
        <span
          v-if="!complete"
          aria-hidden="true"
          class="absolute inset-0 rounded-full border-2 border-border border-t-primary-500 motion-safe:animate-spin"
        />
        <CheckIcon
          v-if="complete"
          class="size-9 text-emerald-500"
          aria-hidden="true"
        />
        <img
          v-else
          src="/logo.svg"
          alt=""
          class="size-9"
        />
      </div>
      <h2
        id="app-update-title"
        class="text-lg font-semibold"
      >
        {{
          $t(
            complete
              ? 'settings.update.progress.completeTitle'
              : 'settings.update.progress.recoveryTitle',
          )
        }}
      </h2>
      <p
        id="app-update-detail"
        class="mt-1 text-sm text-text-secondary"
      >
        {{ $t(detail) }}
      </p>
    </div>
  </dialog>
</template>
