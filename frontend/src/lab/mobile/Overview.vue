<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronRightIcon,
  ServerStackIcon,
  GlobeAltIcon,
  ArrowPathIcon,
  SignalIcon,
} from '@heroicons/vue/24/outline'
import { useMobile } from './useMobile'
import Sheet from './Sheet.vue'
const { state, current, title, active, t, go, show, panel } = useMobile()
const long = ref(false)
const checking = ref(false)
const checks = ref([
  { name: 'DNS', ms: 8 },
  { name: 'IPv4', ms: 22 },
  { name: 'IPv6', ms: 26 },
  { name: 'HTTPS', ms: 49 },
])
let checkTimer: number

function recheck() {
  if (checking.value) return
  checking.value = true
  checkTimer = window.setTimeout(() => {
    const change = state.tick % 2 === 0 ? 2 : -1
    for (const check of checks.value) check.ms = Math.max(1, check.ms + change)
    checking.value = false
  }, 700)
}

onUnmounted(() => clearTimeout(checkTimer))

function sample(i: number, up: boolean) {
  const peak = Math.abs(Math.sin(i * 0.125)) * Math.abs(Math.cos(i * 0.052))
  return up
    ? 0.65 + Math.abs(Math.cos(i * 0.2)) * 1.3 + peak
    : 4 + peak * 10 + Math.sin(i * 0.61) * 1.65 + Math.sin(i * 3.22)
}
const series = computed(() =>
  [false, true].map((up) => {
    const step = long.value ? 5 : 1
    const now = state.tick + 300
    const points = Array.from({ length: 61 }, (_, i) => sample(now - (60 - i) * step, up))
    return {
      up,
      value: points[60]!.toFixed(2),
      path: points
        .map((y, i) => (i ? 'L' : 'M') + i * 6 + ' ' + (100 - y * 5.8).toFixed(1))
        .join(' '),
    }
  }),
)
const subscriptions = computed(() => state.items.filter((r) => r.kind === 'subscriptions'))
const subscriptionStatus = computed(() => {
  if (subscriptions.value.some((s) => s.failed)) return 'failed'
  if (subscriptions.value.some((s) => s.progress)) return 'progress'
  if (subscriptions.value.some((s) => s.updated)) return 'updated'
  return null
})
const deviceCount = computed(() => new Set(active.value.map((r) => r.device)).size)

function openMetric(metric: 'active' | 'devices' | 'latency') {
  if (metric === 'latency') return show('network')
  if (metric === 'devices') return go('connections', { group: 'device' })
  return go('connections', { filter: 'active' })
}
</script>
<template>
  <div class="space-y-4">
    <section
      class="overflow-hidden rounded-[22px] bg-gradient-to-br from-primary-800 to-primary-950 text-white shadow-sm"
    >
      <div class="grid grid-cols-2 px-5 pt-5">
        <div
          v-for="line in series"
          :key="String(line.up)"
        >
          <div
            class="flex items-center gap-1 text-sm font-medium"
            :class="line.up ? 'text-primary-light' : 'text-teal-200'"
          >
            <component
              :is="line.up ? ArrowUpIcon : ArrowDownIcon"
              class="size-4"
              stroke-width="2.5"
            />
            {{ t(line.up ? 'upload' : 'download') }}
          </div>
          <div class="mt-0.5 flex items-baseline gap-1.5">
            <strong class="text-[29px] font-semibold tracking-tight">{{ line.value }}</strong>
            <span class="text-xs text-white/70">MB/s</span>
          </div>
        </div>
      </div>
      <svg
        viewBox="0 0 360 100"
        class="mt-2 h-[100px] w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="traffic"
            x2="0"
            y2="1"
          >
            <stop
              stop-color="#5eead4"
              stop-opacity=".4"
            />
            <stop
              offset="1"
              stop-color="#5eead4"
              stop-opacity="0"
            />
          </linearGradient>
        </defs>
        <path
          d="M0 22H360 M0 55H360 M0 88H360"
          stroke="white"
          stroke-opacity=".14"
          stroke-dasharray="3 5"
        />
        <path
          :d="series[0]!.path + ' L360 100H0Z'"
          fill="url(#traffic)"
        />
        <path
          v-for="line in series"
          :key="String(line.up)"
          :d="line.path"
          class="fill-none stroke-2"
          :class="line.up ? 'stroke-primary-light' : 'stroke-teal-200'"
          stroke-linejoin="round"
        />
      </svg>
      <button
        class="flex min-h-11 w-full items-center justify-between px-5 text-[12px] text-white/80"
        :aria-pressed="long"
        @click="long = !long"
      >
        <span>{{ t(long ? 'five' : 'minute') }} ↔</span>
        <span class="flex items-center gap-1.5">
          <SignalIcon class="size-4" />
          {{ t('live') }}
        </span>
      </button>
    </section>
    <div class="grid grid-cols-3 divide-x divide-border rounded-2xl bg-bg-secondary py-3">
      <button
        v-for="m in ['active', 'devices', 'latency'] as const"
        :key="m"
        class="grid min-h-14 gap-1"
        @click="openMetric(m)"
      >
        <span class="text-sm text-text-secondary">{{ t(m) }}</span>
        <strong class="text-[22px] leading-6 font-semibold">
          {{ m === 'active' ? active.length : m === 'devices' ? deviceCount : current.ms || '—' }}
          <small
            v-if="m === 'latency' && current.ms"
            class="ml-1 text-sm"
          >
            ms
          </small>
        </strong>
      </button>
    </div>
    <div class="divide-y divide-border-light rounded-2xl bg-bg-secondary px-4">
      <button
        class="flex min-h-20 w-full items-center gap-3 text-left"
        @click="go('proxies')"
      >
        <span class="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
          <ServerStackIcon class="size-6" />
        </span>
        <span class="grid grow gap-0.5">
          <span class="text-sm text-text-secondary">{{ t('current') }}</span>
          <strong class="text-lg">{{ title(current.id) }}</strong>
        </span>
        <span
          class="shrink-0 font-medium"
          :class="current.ms ? 'text-success' : 'text-danger'"
        >
          {{ current.ms ? `${current.ms} ms` : t('timeout') }}
        </span>
        <ChevronRightIcon class="size-4 text-text-secondary" />
      </button>
      <button
        class="flex min-h-16 w-full items-center gap-3"
        @click="show('network')"
      >
        <span class="grid size-10 place-items-center rounded-xl bg-success/10 text-success">
          <GlobeAltIcon class="size-6" />
        </span>
        {{ t('network') }}
        <span class="ml-auto text-success">{{ t('healthy') }}</span>
        <ChevronRightIcon class="size-4" />
      </button>
      <button
        class="flex min-h-16 w-full items-center gap-3"
        @click="go('subscriptions')"
      >
        <span class="grid size-10 place-items-center rounded-xl bg-warning/10 text-warning">
          <ArrowPathIcon class="size-6" />
        </span>
        {{ t('subscriptions') }}
        <span
          class="ml-auto shrink-0 text-sm"
          :class="subscriptionStatus === 'failed' ? 'text-danger' : 'text-text-secondary'"
        >
          {{ subscriptionStatus ? t(subscriptionStatus) : subscriptions.length }}
        </span>
        <ChevronRightIcon class="size-4" />
      </button>
    </div>
    <Sheet
      v-if="panel === 'network'"
      :title="t('network')"
    >
      <ul
        class="divide-y divide-border-light"
        :aria-busy="checking"
        aria-live="polite"
      >
        <li
          v-for="check in checks"
          :key="check.name"
          class="flex min-h-12 items-center justify-between gap-3"
        >
          {{ check.name }}
          <span class="text-sm text-success">{{ check.ms }} ms · {{ t('healthy') }}</span>
        </li>
      </ul>
      <button
        class="mt-3 h-12 w-full rounded-xl bg-primary text-on-primary"
        :disabled="checking"
        @click="recheck"
      >
        {{ t(checking ? 'checking' : 'check') }}
      </button>
    </Sheet>
  </div>
</template>
