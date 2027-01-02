<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { EllipsisHorizontalIcon, MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import type { MenuItem } from '../navigation/menu'
import { useInterfaceMotion } from '../../shared/ui/useInterfaceMotion'
import { useDockDrag } from './useDockDrag'

const props = defineProps<{ items: MenuItem[]; open: boolean }>()
defineEmits<{ search: []; more: [] }>()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const motion = useInterfaceMotion()
const active = computed(() => props.items.findIndex((item) => item.path === route.path))
const { position, preview, activate, dragging, press, move, release, cancel, guardClick } =
  useDockDrag()
const selected = computed(() => preview.value ?? active.value)
const highlighted = computed(() => Math.round(selected.value))
const circle =
  'mobile-glass pointer-events-auto grid size-14 shrink-0 touch-manipulation place-items-center focus-visible:outline-2 focus-visible:outline-primary max-[359px]:size-12 motion-safe:transition-transform motion-safe:active:scale-95'

function caption(item: MenuItem) {
  if (item.path === '/dashboard/proxies') return t('nav.mobileProxies')
  if (item.path === '/dashboard/connections') return t('nav.mobileConnections')
  return item.name
}

function finish(event: PointerEvent) {
  const index = release(event, props.items.length)
  if (index !== undefined) return activate(index, router.push(props.items[index]!.path))
}
</script>

<template>
  <nav
    class="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-[25rem] items-center gap-2 px-3 pb-[var(--dock-inset)] text-text-primary max-[359px]:gap-1 max-[359px]:px-2"
    :aria-label="t('nav.navigation')"
  >
    <button
      type="button"
      data-mobile-search
      :class="circle"
      :title="t('nav.search')"
      :aria-label="t('nav.search')"
      @click="$emit('search')"
    >
      <MagnifyingGlassIcon class="size-6 stroke-2" />
    </button>
    <div class="mobile-glass pointer-events-auto flex min-w-0 flex-1 p-1">
      <div
        class="relative isolate flex w-full touch-pan-y select-none [-webkit-touch-callout:none]"
        @pointermove="move($event, items.length)"
        @pointerup="finish"
        @pointercancel="cancel"
        @lostpointercapture="cancel"
        @click.capture="guardClick"
      >
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-y-0 left-0 -z-10 rounded-full bg-text-primary/10 dark:bg-text-primary/15"
          :style="{
            width: 100 / items.length + '%',
            translate: Math.max(0, selected) * 100 + '%',
          }"
          :class="[
            { 'opacity-0': selected < 0, 'dock-lifted': position !== null },
            motion &&
              !dragging &&
              'motion-safe:transition-[translate,scale,opacity] motion-safe:duration-[var(--motion-panel)] motion-safe:ease-[cubic-bezier(.2,.8,.24,1.1)]',
          ]"
        />
        <RouterLink
          v-for="(item, index) in items"
          :key="item.path"
          :to="item.path"
          :aria-label="item.name"
          :title="item.name"
          draggable="false"
          class="group flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full focus-visible:outline-2 focus-visible:outline-primary max-[359px]:h-11"
          :class="highlighted === index ? 'text-primary' : 'text-text-primary'"
          @pointerdown="press($event, index)"
        >
          <component
            :is="item.icon"
            class="pointer-events-none size-6 group-aria-[current=page]:stroke-2 motion-safe:transition-transform"
            :class="{
              'motion-safe:scale-110': position !== null && highlighted === index,
            }"
          />
          <span class="pointer-events-none max-w-full truncate text-[10px] leading-3 font-medium">
            {{ caption(item) }}
          </span>
        </RouterLink>
      </div>
    </div>
    <button
      type="button"
      :class="[circle, { 'text-primary ring-2 ring-primary/50': active < 0 }]"
      :title="t('nav.more')"
      :aria-label="t('nav.more')"
      aria-haspopup="dialog"
      aria-controls="mobile-dashboard-menu"
      :aria-expanded="open"
      @click="$emit('more')"
    >
      <EllipsisHorizontalIcon class="size-7 stroke-2" />
    </button>
  </nav>
</template>
