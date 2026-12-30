<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useMobile } from './useMobile'
import { XMarkIcon } from '@heroicons/vue/24/outline'
defineProps<{ title: string; full?: boolean }>()
const { close, t } = useMobile()
const el = ref<HTMLDialogElement>()
// A modal enters the browser top layer. Align it with the preview frame on desktop.
const frame = ref<Record<string, string>>({})
let observer: ResizeObserver | undefined
onMounted(() => {
  const dialog = el.value!
  const parent = dialog.closest('[data-mobile-frame]')!
  function syncFrame() {
    const rect = parent.getBoundingClientRect()
    frame.value = {
      '--frame-x': rect.left + 'px',
      '--frame-bottom': innerHeight - rect.bottom + 'px',
      '--frame-height': rect.height + 'px',
    }
  }
  observer = new ResizeObserver(syncFrame)
  observer.observe(document.documentElement)
  observer.observe(parent)
  syncFrame()
  dialog.showModal()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  el.value?.close()
})
function onBackdrop(event: MouseEvent) {
  const { top, bottom, left, right } = el.value!.getBoundingClientRect()
  if (
    event.clientX < left ||
    event.clientX > right ||
    event.clientY < top ||
    event.clientY > bottom
  )
    close()
}
</script>
<template>
  <dialog
    ref="el"
    :style="frame"
    :aria-label="title"
    class="fixed inset-0 mx-auto mt-auto w-full max-w-[480px] lg:left-(--frame-x) lg:right-auto lg:bottom-(--frame-bottom) lg:mx-0 lg:w-(--phone) lg:max-h-(--frame-height) lg:rounded-[36px] overflow-y-auto overscroll-contain bg-bg-secondary px-5 pb-[max(24px,env(safe-area-inset-bottom))] text-text-primary shadow-2xl backdrop:bg-black/35 motion-safe:animate-[slide-up_var(--motion-panel)_var(--motion-enter)]"
    :class="full ? 'h-dvh max-h-dvh' : 'max-h-[85dvh] rounded-t-3xl'"
    @cancel.prevent="close"
    @click.self="onBackdrop"
  >
    <header
      class="sticky top-0 z-10 flex min-h-16 items-center justify-between gap-2 bg-bg-secondary pt-[env(safe-area-inset-top)]"
    >
      <h2 class="truncate text-2xl font-semibold">{{ title }}</h2>
      <button
        class="grid size-11 shrink-0 place-items-center"
        :title="t('close')"
        :aria-label="t('close')"
        @click="close"
      >
        <XMarkIcon class="size-6" />
      </button>
    </header>
    <slot />
  </dialog>
</template>
