<script setup lang="ts">
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useMobile } from './useMobile'
import { hosts } from './model'
import Sheet from './Sheet.vue'
import Search from './Search.vue'
const { page, panel, show, t, state } = useMobile()
const feeds = ['sing-box', 'sing-box-easy']
const feed = ref(0)
const query = ref('')
const level = ref('')
const paused = ref(false)
const follow = ref(true)
const list = ref<HTMLElement>()
const selected = ref('')
const copied = ref<'copy' | 'copied' | 'fail'>('copy')
function create(id: number, app: number) {
  const severity = ['INFO', 'INFO', 'WARN', 'INFO', 'ERROR', 'DEBUG'][id % 6]!
  const host = hosts[id % hosts.length]
  const message = app
    ? [
        'GET /api/v1/connections 200',
        'subscription Atlas refreshed',
        'slow request /api/v1/status',
        'service running',
        'subscription Pacific: request timed out',
        'sync completed',
      ][id % 6]
    : [
        'inbound/mixed: connection to ' + host + ':443',
        'outbound/vless: connected to ' + host,
        'dns: slow response from ' + host,
        'router: match domain → Global',
        'dns: exchange failed for ' + host + ' IN A: context deadline exceeded',
        'router: sniffed protocol tls',
      ][id % 6]
  return {
    id,
    severity,
    time: new Date(1735689600000 + id * 1000).toISOString().slice(11, 19),
    message: message!,
  }
}
const lines = ref(feeds.map((_, app) => Array.from({ length: 30 }, (_, i) => create(i, app))))
const rows = computed(() => {
  const search = query.value.trim().toLowerCase()
  return lines.value[feed.value]!.filter(
    (r) =>
      (!level.value || level.value === r.severity) &&
      `${r.time} ${r.severity} ${r.message}`.toLowerCase().includes(search),
  )
})

let visible = false
function scrollToLatest() {
  if (list.value) list.value.scrollTop = list.value.scrollHeight
}
function resumeFollowing() {
  follow.value = true
  scrollToLatest()
}
function updateFollowing() {
  const el = list.value
  if (visible && el) follow.value = el.scrollHeight - el.scrollTop - el.clientHeight <= 2
}
onActivated(() => {
  visible = true
  if (follow.value) scrollToLatest()
})
onDeactivated(() => {
  visible = false
})
watch(
  () => state.tick,
  (tick) => {
    if (!visible || paused.value || page.value !== 'logs' || panel.value || tick % 2) return
    lines.value.forEach((l, i) => {
      l.push(create(29 + tick / 2, i))
      if (l.length > 300) l.shift()
    })
  },
)
watch(
  rows,
  () => {
    if (visible && follow.value) scrollToLatest()
  },
  { flush: 'post' },
)
function detail(text: string) {
  selected.value = text
  copied.value = 'copy'
  void show('line')
}
async function copy() {
  try {
    await navigator.clipboard.writeText(selected.value)
    copied.value = 'copied'
  } catch {
    copied.value = 'fail'
  }
}
</script>
<template>
  <div class="flex h-full flex-col gap-3">
    <div class="flex items-center gap-4">
      <button
        v-for="(name, i) in feeds"
        :key="name"
        class="min-h-11 border-b-2 border-transparent aria-pressed:border-primary aria-pressed:font-bold"
        :aria-pressed="feed === i"
        @click="feed = i"
      >
        {{ name }}
      </button>
      <button
        class="ml-auto min-h-11 text-primary"
        @click="paused = !paused"
      >
        {{ t(paused ? 'resume' : 'pause') }}
      </button>
    </div>
    <div class="flex gap-2">
      <Search v-model="query" />
      <select
        v-model="level"
        :aria-label="t('level')"
        class="w-28! rounded-xl! bg-bg-secondary!"
      >
        <option value="">{{ t('all') }}</option>
        <option
          v-for="l in ['INFO', 'WARN', 'ERROR', 'DEBUG']"
          :key="l"
        >
          {{ l }}
        </option>
      </select>
    </div>
    <div class="relative min-h-0 flex-1">
      <div
        ref="list"
        class="h-full divide-y divide-white/10 overflow-y-auto overscroll-contain rounded-2xl bg-primary-900 px-4 font-mono text-sm text-white"
        :aria-label="t('logs')"
        role="region"
        tabindex="0"
        @scroll="updateFollowing"
      >
        <p
          v-if="!rows.length"
          class="py-8 text-center"
          role="status"
        >
          {{ t('unavailable') }}
        </p>
        <button
          v-for="r in rows"
          :key="r.id"
          class="block w-full py-3 text-left wrap-anywhere"
          @click="detail(r.time + ' ' + r.severity + ' ' + r.message)"
        >
          <span class="mr-3 text-white/65">{{ r.time }}</span>
          <strong
            :class="{
              'text-rose-300': r.severity === 'ERROR',
              'text-amber-200': r.severity === 'WARN',
              'text-teal-200': r.severity === 'INFO',
            }"
          >
            {{ r.severity }}
          </strong>
          <span class="mt-1 block">{{ r.message }}</span>
        </button>
      </div>
      <button
        v-if="!follow"
        class="absolute right-3 bottom-3 min-h-11 rounded-full bg-bg-secondary px-4 shadow-lg"
        @click="resumeFollowing"
      >
        ↓ {{ t('latest') }}
      </button>
    </div>
    <Sheet
      v-if="panel === 'line' && selected"
      :title="t('detail')"
    >
      <p class="font-mono wrap-anywhere">{{ selected }}</p>
      <button
        class="mt-4 min-h-12 w-full rounded-xl bg-primary text-on-primary"
        @click="copy"
      >
        {{ t(copied) }}
      </button>
    </Sheet>
  </div>
</template>
