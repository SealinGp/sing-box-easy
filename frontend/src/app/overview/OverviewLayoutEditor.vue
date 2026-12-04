<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Bars3Icon, XMarkIcon } from '@heroicons/vue/24/outline'
import Button from '../../shared/ui/Button.vue'
import OverviewCardSlot from './OverviewCardSlot.vue'
import { moveCard, overviewSlots, type SortCard } from './overviewSort'
import { dragScrollSpeed } from '../../shared/ui/dragAutoScroll'

const props = defineProps<{ cards: SortCard[]; hidden: string[]; columns: number }>()
const emit = defineEmits<{
  move: [from: number, to: number]
  hide: [id: string]
  add: [slotId: string, id: string]
}>()
const { t } = useI18n()
const root = ref<HTMLElement>()
const source = ref<number | null>(null)
const target = ref<number | null>(null)
const pointer = ref<{ x: number; y: number } | null>(null)
const announcement = ref('')
const available = computed(() => props.cards.filter((card) => props.hidden.includes(card.id)))
const baseSlots = computed(() => overviewSlots(props.cards, props.columns))
const previewCards = computed(() =>
  source.value !== null && target.value !== null
    ? moveCard(props.cards, source.value, target.value)
    : props.cards,
)
const slots = computed(() => overviewSlots(previewCards.value, props.columns))
const carried = computed(() => (source.value === null ? null : props.cards[source.value]))
const rows = computed(() =>
  Math.max(1, ...slots.value.map((s) => s.row), ...baseSlots.value.map((s) => s.row)),
)
const cells = computed(() =>
  Array.from({ length: rows.value * props.columns }, (_, i) => ({
    row: Math.floor(i / props.columns) + 1,
    column: (i % props.columns) + 1,
  })),
)
let capture: HTMLElement | undefined
let pointerId: number | undefined
let frame = 0
let startPoint = { x: 0, y: 0 }
let armed: number | null = null
let originRects: { index: number; x: number; y: number }[] = []
let scrollParent: HTMLElement | undefined
let initialScroll = 0
let moved = false

function clear() {
  cancelAnimationFrame(frame)
  armed = null
  source.value = target.value = null
  pointer.value = null
  if (capture && pointerId !== undefined && capture.hasPointerCapture(pointerId))
    capture.releasePointerCapture(pointerId)
  capture = undefined
  pointerId = undefined
}
function hitTest() {
  if (!pointer.value || !root.value) return
  const box = root.value.getBoundingClientRect()
  if (
    pointer.value.x < box.left ||
    pointer.value.x > box.right ||
    pointer.value.y < box.top ||
    pointer.value.y > box.bottom
  ) {
    target.value = null
    return
  }
  const scrollDelta = (scrollParent?.scrollTop ?? 0) - initialScroll
  const nearest = [...originRects].sort(
    (a, b) =>
      Math.hypot(pointer.value!.x - a.x, pointer.value!.y - a.y + scrollDelta) -
      Math.hypot(pointer.value!.x - b.x, pointer.value!.y - b.y + scrollDelta),
  )[0]
  target.value = nearest?.index ?? null
}
function tick() {
  if (!pointer.value) return
  if (scrollParent) {
    const box =
      scrollParent === document.scrollingElement
        ? { top: 0, bottom: innerHeight }
        : scrollParent.getBoundingClientRect()
    const speed = dragScrollSpeed(
      pointer.value.y,
      Math.max(0, box.top),
      Math.min(innerHeight, box.bottom),
    )
    if (speed) scrollParent.scrollBy({ top: speed / 60, behavior: 'instant' })
  }
  hitTest()
  frame = requestAnimationFrame(tick)
}
function down(index: number, event: PointerEvent) {
  if (event.button !== 0 || armed !== null) return
  capture = root.value!
  pointerId = event.pointerId
  armed = index
  moved = false
  startPoint = { x: event.clientX, y: event.clientY }
  capture.setPointerCapture(event.pointerId)
  // Freeze hit regions for this gesture: animated preview cards must not
  // chase the pointer or cause the destination to oscillate.
  originRects = [...root.value!.querySelectorAll<HTMLElement>('[data-sort-card]')].map((el) => {
    const box = el.getBoundingClientRect()
    return {
      index: Number(el.dataset.sortCard),
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    }
  })
  scrollParent = root.value?.parentElement ?? undefined
  while (scrollParent && !/(auto|scroll)/.test(getComputedStyle(scrollParent).overflowY))
    scrollParent = scrollParent.parentElement ?? undefined
  scrollParent ??= document.scrollingElement as HTMLElement
  initialScroll = scrollParent.scrollTop
}
function move(event: PointerEvent) {
  if (armed === null || event.pointerId !== pointerId) return
  if (!moved && Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y) < 5) return
  event.preventDefault()
  pointer.value = { x: event.clientX, y: event.clientY }
  if (!moved) {
    moved = true
    source.value = armed
    target.value = armed
    frame = requestAnimationFrame(tick)
  }
  hitTest()
}
function up(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  const from = source.value,
    to = target.value
  clear()
  if (from !== null && to !== null) commit(from, to)
}
function commit(from: number, to: number) {
  const id = props.cards[from]?.id
  if (!id || to < 0 || to >= props.cards.length || from === to) return
  announcement.value = t('overview.layout.moved', {
    name: t(props.cards[from]!.title),
    position: to + 1,
  })
  emit('move', from, to)
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus({ preventScroll: true }),
  )
}
function remove(id: string) {
  clear()
  emit('hide', id)
  void nextTick(() =>
    root.value?.querySelector<HTMLElement>(`[data-card-id="${id}"] [data-add-card]`)?.focus(),
  )
}
function add(slotId: string, id: string) {
  emit('add', slotId, id)
  void nextTick(() => root.value?.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus())
}
function key(index: number, event: KeyboardEvent) {
  if (event.key === 'Escape') {
    clear()
    event.preventDefault()
    return
  }
  const delta = (
    { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -props.columns, ArrowDown: props.columns } as Record<
      string,
      number
    >
  )[event.key]
  if (delta !== undefined) {
    event.preventDefault()
    commit(index, index + delta)
  }
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape') clear()
}
window.addEventListener('keydown', escape)
window.addEventListener('blur', clear)
watch(() => props.columns, clear)
onBeforeUnmount(() => {
  clear()
  window.removeEventListener('keydown', escape)
  window.removeEventListener('blur', clear)
})
</script>

<template>
  <div class="layout-editor">
    <p class="text-sm text-gray-500 dark:text-gray-400 mb-3">
      {{ t('overview.layout.capacity', { count: columns }) }}
    </p>
    <div
      ref="root"
      class="sort-grid relative grid gap-4"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="clear"
      @lostpointercapture="clear"
      :style="{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${rows}, 132px)`,
      }"
      :aria-label="t('overview.layout.arranging')"
    >
      <div
        v-for="(cell, index) in cells"
        :key="`cell-${index}`"
        class="sort-cell flex items-center justify-center rounded-surface border border-dashed border-border bg-primary/3 text-text-secondary opacity-55"
        :style="{ gridColumn: cell.column, gridRow: cell.row }"
        aria-hidden="true"
      >
        <span>{{ cell.column }}</span>
      </div>
      <TransitionGroup
        move-class="motion-safe:transition-transform motion-safe:duration-[var(--motion-feedback)] motion-safe:ease-[var(--motion-continuous)]"
      >
        <div
          v-for="slot in slots"
          :key="slot.id"
          class="sort-card relative z-1 flex min-w-0 flex-col justify-between rounded-surface border border-[var(--glass-border-muted)] bg-[var(--glass-bg-strong)] shadow-surface p-3 [&.is-empty]:border-dashed [&.is-empty]:shadow-none [&.is-empty]:bg-transparent [&.is-empty]:p-0 [&.is-landing]:border-2 [&.is-landing]:border-dashed [&.is-landing]:border-primary [&.is-landing]:bg-primary/13 [&.is-landing]:shadow-[inset_0_2px_12px_color-mix(in_srgb,var(--color-primary)_15%,transparent),0_4px_18px_#00000012] [&.is-landing]:pointer-events-none"
          :data-sort-card="props.cards.findIndex((c) => c.id === slot.id)"
          :data-card-id="slot.id"
          :class="{ 'is-landing': carried?.id === slot.id, 'is-empty': hidden.includes(slot.id) }"
          :style="{ gridColumn: `${slot.column} / span ${slot.span}`, gridRow: slot.row }"
        >
          <OverviewCardSlot
            v-if="hidden.includes(slot.id)"
            :cards="available"
            @select="(id) => add(slot.id, id)"
          />
          <div
            v-else-if="carried?.id === slot.id"
            class="landing-label absolute inset-0 flex flex-col items-center justify-center text-center text-[12px] text-text-secondary [&_strong]:block [&_strong]:mt-1.5 [&_strong]:text-text-primary"
          >
            {{ t('overview.layout.dropHere') }}
            <strong>{{ t(carried.title) }}</strong>
          </div>
          <div
            v-if="!hidden.includes(slot.id)"
            class="sort-content flex flex-1 flex-col justify-between"
            :style="{ visibility: carried?.id === slot.id ? 'hidden' : undefined }"
          >
            <button
              type="button"
              class="remove-card absolute top-2 right-2 icon-action"
              :disabled="source !== null"
              :aria-label="
                t('overview.layout.remove', { name: t(previewCards[slot.index]!.title) })
              "
              @click="remove(slot.id)"
            >
              <XMarkIcon class="h-4 w-4" />
            </button>
            <button
              type="button"
              class="sort-handle flex flex-1 w-full items-center gap-2.5 pr-[30px] text-left font-semibold cursor-grab touch-none select-none rounded-[5px] focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-3"
              :data-handle="slot.id"
              :aria-label="
                t('overview.layout.handle', { name: t(previewCards[slot.index]!.title) })
              "
              @pointerdown="down(slot.index, $event)"
              @keydown="key(slot.index, $event)"
              @dragstart.prevent
            >
              <Bars3Icon class="h-5 w-5 shrink-0" />
              <span>{{ t(previewCards[slot.index]!.title) }}</span>
            </button>
            <div
              class="sort-details flex items-center justify-between text-[12px] text-text-secondary"
            >
              <span>
                {{
                  slot.span === columns && slot.id === 'route-topology'
                    ? t('overview.layout.fullWidth')
                    : t('overview.layout.position', { row: slot.row, column: slot.column })
                }}
              </span>
              <div class="flex">
                <Button
                  variant="ghost"
                  size="sm"
                  :disabled="slot.index === 0 || source !== null"
                  :aria-label="
                    t('overview.layout.earlier', { name: t(previewCards[slot.index]!.title) })
                  "
                  @click="commit(slot.index, slot.index - 1)"
                >
                  ←
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  :disabled="slot.index === cards.length - 1 || source !== null"
                  :aria-label="
                    t('overview.layout.later', { name: t(previewCards[slot.index]!.title) })
                  "
                  @click="commit(slot.index, slot.index + 1)"
                >
                  →
                </Button>
              </div>
            </div>
          </div>
        </div>
      </TransitionGroup>
    </div>
    <p
      class="sr-only"
      role="status"
    >
      {{ announcement }}
    </p>
    <Teleport to="body">
      <div
        v-if="carried && pointer"
        class="sort-ghost pointer-events-none fixed z-[9999] flex items-center gap-3 p-5 max-w-60 rounded-surface border border-[var(--glass-border-muted)] bg-[var(--glass-bg-strong)] shadow-[0_16px_40px_#00000035] rotate-2 font-semibold"
        :style="{ left: `${pointer.x + 16}px`, top: `${pointer.y + 16}px` }"
        aria-hidden="true"
      >
        <Bars3Icon class="h-5 w-5" />
        {{ t(carried.title) }}
      </div>
    </Teleport>
  </div>
</template>
