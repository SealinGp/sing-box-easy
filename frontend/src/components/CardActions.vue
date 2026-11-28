<script setup lang="ts">
import { ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { EllipsisHorizontalIcon } from '@heroicons/vue/24/outline'
import TooltipTarget from './TooltipTarget.vue'
import Popover from '../volt/Popover.vue'
const { t } = useI18n()
const panel = ref<InstanceType<typeof Popover>>()
const open = ref(false)
async function act(event: MouseEvent) {
  const button = (event.target as Element).closest('button')
  // Confirmation popovers keep their trigger available until resolved.
  if (!button || button.disabled || button.hasAttribute('aria-haspopup')) return
  await nextTick()
  panel.value?.hide()
}
function navigate(event: KeyboardEvent) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const buttons = [
    ...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    ),
  ]
  if (!buttons.length) return
  event.preventDefault()
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
  buttons[next]?.focus()
}
</script>
<template>
  <div class="card-actions absolute right-4 top-4">
    <TooltipTarget
      as="button"
      type="button"
      class="card-actions-trigger flex size-8 cursor-pointer items-center justify-center rounded-control text-text-secondary hover:bg-bg-tertiary hover:text-text-primary aria-expanded:bg-bg-tertiary aria-expanded:text-text-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      :text="t('common.moreActions')"
      :aria-label="t('common.moreActions')"
      aria-haspopup="dialog"
      :aria-expanded="open"
      @click.stop="panel?.toggle($event)"
      @mousedown.stop
    >
      <EllipsisHorizontalIcon
        class="h-5 w-5"
        aria-hidden="true"
      />
    </TooltipTarget>
    <Popover
      ref="panel"
      interaction="menu"
      :aria-label="t('common.moreActions')"
      panel-class="card-actions-panel w-52!"
      content-class="p-1.5"
      @show="open = true"
      @hide="open = false"
    >
      <div
        class="card-actions-items"
        :class="[
          '[&>div]:flex [&>div]:flex-col [&>div]:items-stretch [&>div]:gap-0.5 [&>div>span]:flex',
          '[&_button]:h-auto [&_button]:min-h-9 [&_button]:w-full [&_button]:justify-start [&_button]:gap-2 [&_button]:px-2.5 [&_button]:py-1.5 [&_button]:text-[13px] [&_button]:shadow-none',
          '[&_.semantic-action-label]:inline [&_.semantic-action-label]:truncate [&_.copy-action]:h-auto [&_.copy-action]:w-full',
          '[&_.copy-action]:after:content-[attr(aria-label)] [&_button:has(>svg:only-child)]:after:content-[attr(aria-label)] [&_button:has(>.ui-control-content>svg:only-child)]:after:content-[attr(aria-label)]',
        ]"
        role="group"
        :aria-label="t('common.moreActions')"
        @click="act"
        @keydown="navigate"
      >
        <slot />
      </div>
    </Popover>
  </div>
</template>
