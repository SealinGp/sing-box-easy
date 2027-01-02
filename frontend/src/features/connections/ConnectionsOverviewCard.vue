<script setup lang="ts">
/**
 * Overview card: how much traffic sing-box is carrying right now, and over the
 * last minute.
 *
 * TWO PANELS, ONE TIME AXIS — NOT ONE CHART WITH TWO Y-SCALES
 * ──────────────────────────────────────────────────────────
 * Download and upload are the same quantity in the same unit, so they share a
 * panel and one axis: that is what lets the eye compare them. The connection
 * count is a different quantity in a different unit. Drawn on the speed chart
 * with its own right-hand scale it would cross the speed lines at points that
 * mean nothing, and every reader would have to work out which line belongs to
 * which axis before either number meant anything. So it gets its own short
 * panel underneath, on the same time axis — the same decision
 * `ProbeTrendChart` makes for availability and latency.
 *
 * No chart library, for the reason that file gives: these are two line panels,
 * and a dependency to draw them would outweigh the card.
 *
 * The SVGs stretch to the card (`preserveAspectRatio="none"`) with
 * `vector-effect: non-scaling-stroke`, so lines keep their weight at any
 * width. Text is NOT in the SVG for that reason — stretched glyphs — and sits
 * in HTML over the plot instead.
 */
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import Tooltip from '../../shared/ui/Tooltip.vue'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useConnectionStats } from './internal/useConnectionStats'
import { useConnectionContext } from './context'
import { formatBytes } from '../../shared/formatBytes'
import { formatRate } from '../../shared/flowOverlay'
import {
  WINDOW_SAMPLES,
  countCeiling,
  rateCeiling,
  sampleIndexAt,
  sampleX,
  seriesPath,
  valueY,
} from '../../shared/trafficChart'

const { t } = useI18n()
const phone = usePhoneLayout()
const { running } = useConnectionContext()

const { totals, history, error } = useConnectionStats(running, () =>
  t('overview.connections.streamFailed'),
)

// viewBox units. Only the ratio between the two heights matters: the speed
// panel is the subject, the count panel is context.
const WIDTH = 600
const SPEED_HEIGHT = 110
const COUNT_HEIGHT = 44
const speedSize = { width: WIDTH, height: SPEED_HEIGHT }
const countSize = { width: WIDTH, height: COUNT_HEIGHT }

const speedTop = computed(() =>
  rateCeiling(Math.max(0, ...history.value.map((s) => Math.max(s.down, s.up)))),
)
const countTop = computed(() =>
  countCeiling(Math.max(0, ...history.value.map((s) => s.connections))),
)

const downPath = computed(() =>
  seriesPath(
    history.value.map((s) => s.down),
    speedTop.value,
    speedSize,
  ),
)
const upPath = computed(() =>
  seriesPath(
    history.value.map((s) => s.up),
    speedTop.value,
    speedSize,
  ),
)
const countPath = computed(() =>
  seriesPath(
    history.value.map((s) => s.connections),
    countTop.value,
    countSize,
  ),
)

/**
 * Hover. One crosshair across BOTH panels — they share the time axis, so a
 * moment is a column through the whole card — and a small card beside the
 * crosshair gives that moment's three values.
 *
 * The values appear AT the pointer. An earlier version rewrote the readout row
 * at the top of the card instead, which meant pointing at one place and reading
 * the answer in another; the readout now always means "now" and never changes
 * under a hover.
 */
const hoverIndex = ref(-1)

const onMove = (event: PointerEvent) => {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (rect.width <= 0) return
  hoverIndex.value = sampleIndexAt((event.clientX - rect.left) / rect.width, history.value.length)
  tipPoint.value = {
    x: rect.left + (sampleX(hoverIndex.value, history.value.length, WIDTH) / WIDTH) * rect.width,
    y: rect.top + 12,
  }
}
const onLeave = () => {
  hoverIndex.value = -1
}

const hovered = computed(() =>
  hoverIndex.value >= 0 ? (history.value[hoverIndex.value] ?? null) : null,
)
const latest = computed(() => history.value[history.value.length - 1] ?? null)

/**
 * Which side of the crosshair the tooltip opens on. It flips past the middle
 * so it never runs off the card's edge — and since data fills from the right,
 * that also keeps it over the older part of the line, not the newest.
 */
const tipPoint = ref({ x: 0, y: 0 })

const hoverX = computed(() =>
  hovered.value ? sampleX(hoverIndex.value, history.value.length, WIDTH) : 0,
)
/** Marker positions as percentages, for the HTML dots over the stretched SVGs. */
const marker = computed(() => {
  const point = hovered.value
  if (!point) return null
  return {
    left: `${(hoverX.value / WIDTH) * 100}%`,
    down: `${(valueY(point.down, speedTop.value, SPEED_HEIGHT) / SPEED_HEIGHT) * 100}%`,
    up: `${(valueY(point.up, speedTop.value, SPEED_HEIGHT) / SPEED_HEIGHT) * 100}%`,
    count: `${(valueY(point.connections, countTop.value, COUNT_HEIGHT) / COUNT_HEIGHT) * 100}%`,
  }
})

const when = computed(() => {
  const point = hovered.value
  const now = latest.value
  if (!point || !now) return t('overview.connections.now')
  const seconds = Math.max(0, Math.round((now.at - point.at) / 1000))
  return seconds === 0
    ? t('overview.connections.now')
    : t('overview.connections.ago', { n: seconds })
})

const rate = (value: number) => `${formatRate(value)}/s`

const summary = computed(() => {
  const point = latest.value
  return point
    ? t('overview.connections.chartSummary', {
        down: rate(point.down),
        up: rate(point.up),
        n: point.connections,
        seconds: WINDOW_SAMPLES,
      })
    : t('overview.connections.waiting')
})
</script>

<template>
  <div
    class="traffic-overview-card [--series-down:#1575ff] [--series-up:#eb6834] [--series-count:#14996a] dark:[--series-down:#3987e5] dark:[--series-up:#d95926] dark:[--series-count:#199e70] bg-white dark:bg-slate-800 p-4 rounded-surface shadow-surface"
  >
    <div class="mb-2 flex items-baseline justify-between gap-3">
      <h3 class="text-lg font-semibold text-gray-700 dark:text-gray-300">
        {{ $t('overview.connections.title') }}
      </h3>
      <RouterLink
        :to="
          phone
            ? { path: '/dashboard/connections', query: { group: 'device' } }
            : '/dashboard/connections'
        "
        class="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
      >
        {{ $t('overview.connections.open') }}
      </RouterLink>
    </div>

    <p
      v-if="!running"
      class="py-6 text-center text-sm text-gray-500 dark:text-gray-400"
    >
      {{ $t('overview.connections.stopped') }}
    </p>

    <template v-else>
      <!--
        The legend IS the readout: each series is named once, beside its swatch
        and its current value, so identity never rests on colour alone and the
        numbers are in ink, not in the series colour.
      -->
      <div
        class="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px] max-md:gap-x-2 max-md:[&_b]:text-[13px] max-md:[&>span]:gap-1"
      >
        <span class="inline-flex items-baseline gap-[5px]">
          <i
            class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-down)]"
            aria-hidden="true"
          ></i>
          <span class="text-text-secondary">{{ $t('overview.connections.down') }}</span>
          <b class="text-[14px] font-semibold tabular-nums text-text-primary">
            {{ latest ? rate(latest.down) : '–' }}
          </b>
        </span>
        <span class="inline-flex items-baseline gap-[5px]">
          <i
            class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-up)]"
            aria-hidden="true"
          ></i>
          <span class="text-text-secondary">{{ $t('overview.connections.up') }}</span>
          <b class="text-[14px] font-semibold tabular-nums text-text-primary">
            {{ latest ? rate(latest.up) : '–' }}
          </b>
        </span>
        <span class="inline-flex items-baseline gap-[5px]">
          <i
            class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-count)]"
            aria-hidden="true"
          ></i>
          <span class="text-text-secondary">{{ $t('overview.connections.active') }}</span>
          <b class="text-[14px] font-semibold tabular-nums text-text-primary">
            {{ latest ? latest.connections : '–' }}
          </b>
        </span>
      </div>

      <div
        class="relative flex flex-col gap-1.5 cursor-crosshair touch-pan-y"
        role="img"
        :aria-label="summary"
        @pointermove="onMove"
        @pointerleave="onLeave"
      >
        <!-- Speed: download (filled) and upload on one axis. -->
        <div
          class="relative [&_svg]:block [&_svg]:size-full [&_svg]:overflow-visible h-[110px] max-md:h-16"
        >
          <span
            class="pointer-events-none absolute top-0.5 left-0 z-1 text-[10px] tabular-nums text-text-tertiary"
          >
            {{ rate(speedTop) }}
          </span>
          <svg
            :viewBox="`0 0 ${WIDTH} ${SPEED_HEIGHT}`"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              class="stroke-border stroke-1 [vector-effect:non-scaling-stroke]"
              x1="0"
              :x2="WIDTH"
              :y1="SPEED_HEIGHT / 2"
              :y2="SPEED_HEIGHT / 2"
            />
            <line
              class="stroke-border stroke-1 [vector-effect:non-scaling-stroke]"
              x1="0"
              :x2="WIDTH"
              y1="0.5"
              y2="0.5"
            />
            <path
              v-if="downPath.area"
              :d="downPath.area"
              class="stroke-none fill-[var(--series-down)]/14"
            />
            <path
              v-if="downPath.line"
              :d="downPath.line"
              class="fill-none stroke-2 [stroke-linejoin:round] [stroke-linecap:round] [vector-effect:non-scaling-stroke] stroke-[var(--series-down)]"
            />
            <path
              v-if="upPath.line"
              :d="upPath.line"
              class="fill-none stroke-2 [stroke-linejoin:round] [stroke-linecap:round] [vector-effect:non-scaling-stroke] stroke-[var(--series-up)]"
            />
            <line
              v-if="hovered"
              class="stroke-text-tertiary stroke-1 [vector-effect:non-scaling-stroke]"
              :x1="hoverX"
              :x2="hoverX"
              y1="0"
              :y2="SPEED_HEIGHT"
            />
          </svg>
          <template v-if="marker">
            <i
              class="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-[#151c25] bg-[var(--series-down)]"
              :style="{ left: marker.left, top: marker.down }"
            ></i>
            <i
              class="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-[#151c25] bg-[var(--series-up)]"
              :style="{ left: marker.left, top: marker.up }"
            ></i>
          </template>
        </div>

        <!-- Connection count: its own panel, its own axis, the same time axis. -->
        <div
          class="relative [&_svg]:block [&_svg]:size-full [&_svg]:overflow-visible h-11 max-md:h-7"
        >
          <span
            class="pointer-events-none absolute top-0.5 left-0 z-1 text-[10px] tabular-nums text-text-tertiary"
          >
            {{ countTop }}
          </span>
          <svg
            :viewBox="`0 0 ${WIDTH} ${COUNT_HEIGHT}`"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              class="stroke-border stroke-1 [vector-effect:non-scaling-stroke]"
              x1="0"
              :x2="WIDTH"
              y1="0.5"
              y2="0.5"
            />
            <path
              v-if="countPath.area"
              :d="countPath.area"
              class="stroke-none fill-[var(--series-count)]/14"
            />
            <path
              v-if="countPath.line"
              :d="countPath.line"
              class="fill-none stroke-2 [stroke-linejoin:round] [stroke-linecap:round] [vector-effect:non-scaling-stroke] stroke-[var(--series-count)]"
            />
            <line
              v-if="hovered"
              class="stroke-text-tertiary stroke-1 [vector-effect:non-scaling-stroke]"
              :x1="hoverX"
              :x2="hoverX"
              y1="0"
              :y2="COUNT_HEIGHT"
            />
          </svg>
          <i
            v-if="marker"
            class="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white dark:border-[#151c25] bg-[var(--series-count)]"
            :style="{ left: marker.left, top: marker.count }"
          ></i>
        </div>

        <!--
          Rendered inside the plot area and positioned from the same percentage
          as the crosshair, so it tracks the sample, not the raw pointer: it
          steps with the data and does not jitter with every pixel of movement.
        -->
        <Tooltip
          :visible="!!hovered && !!marker"
          :point="tipPoint"
          :width="200"
          @dismiss="onLeave"
        >
          <template #content>
            <div
              v-if="hovered"
              class="flex flex-col gap-[3px]"
            >
              <span class="text-[10px] tabular-nums text-text-secondary">{{ when }}</span>
              <span
                class="flex items-center gap-1.5 [&_b]:ml-auto [&_b]:pl-2.5 [&_b]:font-semibold [&_b]:tabular-nums"
              >
                <i
                  class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-down)]"
                  aria-hidden="true"
                ></i>
                <span class="text-text-secondary">{{ $t('overview.connections.down') }}</span>
                <b>{{ rate(hovered.down) }}</b>
              </span>
              <span
                class="flex items-center gap-1.5 [&_b]:ml-auto [&_b]:pl-2.5 [&_b]:font-semibold [&_b]:tabular-nums"
              >
                <i
                  class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-up)]"
                  aria-hidden="true"
                ></i>
                <span class="text-text-secondary">{{ $t('overview.connections.up') }}</span>
                <b>{{ rate(hovered.up) }}</b>
              </span>
              <span
                class="flex items-center gap-1.5 [&_b]:ml-auto [&_b]:pl-2.5 [&_b]:font-semibold [&_b]:tabular-nums"
              >
                <i
                  class="h-[3px] w-2.5 flex-none self-center rounded-sm bg-[var(--series-count)]"
                  aria-hidden="true"
                ></i>
                <span class="text-text-secondary">{{ $t('overview.connections.active') }}</span>
                <b>{{ hovered.connections }}</b>
              </span>
            </div>
          </template>
        </Tooltip>

        <div class="flex justify-between text-[10px] text-text-tertiary">
          <span>{{ $t('overview.connections.windowStart', { n: WINDOW_SAMPLES }) }}</span>
          <span>{{ $t('overview.connections.now') }}</span>
        </div>
      </div>

      <p
        v-if="error"
        class="mt-2 text-xs text-red-600 dark:text-red-400"
      >
        {{ error }}
      </p>

      <dl
        class="mt-2.5 grid grid-cols-3 gap-2 border-t border-border pt-2.5 max-md:mt-1.5 max-md:pt-1.5 [&_dt]:text-[10px] [&_dt]:tracking-wide [&_dt]:uppercase [&_dt]:text-text-secondary [&_dd]:m-0 [&_dd]:text-[14px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-text-primary"
      >
        <div>
          <dt>{{ $t('overview.connections.totalDown') }}</dt>
          <dd>{{ totals ? formatBytes(totals.download_total) : '–' }}</dd>
        </div>
        <div>
          <dt>{{ $t('overview.connections.totalUp') }}</dt>
          <dd>{{ totals ? formatBytes(totals.upload_total) : '–' }}</dd>
        </div>
        <div>
          <dt>{{ $t('overview.connections.memory') }}</dt>
          <dd>{{ totals ? formatBytes(totals.memory) : '–' }}</dd>
        </div>
      </dl>
    </template>
  </div>
</template>
