<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronRightIcon } from '@heroicons/vue/24/outline'
import { useMobile } from './useMobile'
import Search from './Search.vue'
import Sheet from './Sheet.vue'
const { state, page, t, show, panel, title, current, close } = useMobile()
const route = useRoute()
const filters = ['active', 'closed', 'all'] as const
const filter = ref<(typeof filters)[number]>('active')
const paused = ref<number>()
const query = ref('')
const grouped = ref(false)
watch(
  [page, () => route.query.group, () => route.query.filter],
  ([currentPage, group, status]) => {
    if (currentPage !== 'connections' || (group !== 'device' && status !== 'active')) return
    grouped.value = group === 'device'
    filter.value = 'active'
    query.value = ''
  },
  { immediate: true },
)

const focused = computed(() =>
  state.connections.find((row) => String(row.id) === route.query.session),
)
const rows = computed(() => {
  const q = query.value.trim().toLowerCase()
  const matches = state.connections.filter(
    (r) =>
      (filter.value === 'all' || r.closed === (filter.value === 'closed')) &&
      [r.device, r.ip, r.host, r.protocol].join(' ').toLowerCase().includes(q),
  )
  return grouped.value ? matches.sort((a, b) => a.device.localeCompare(b.device)) : matches
})
function inspect(id: number) {
  void show('session', { session: String(id) })
}
function disconnect() {
  if (!focused.value) return
  focused.value.closed = true
  close()
}
</script>
<template>
  <div class="space-y-3">
    <div class="grid grid-cols-3 rounded-xl bg-border-light p-1">
      <button
        v-for="f in filters"
        :key="f"
        :aria-pressed="filter === f"
        class="min-h-11 rounded-lg aria-pressed:bg-bg-secondary aria-pressed:font-semibold aria-pressed:shadow-sm"
        @click="filter = f"
      >
        {{ t(f) }}
        {{ state.connections.filter((r) => f === 'all' || r.closed === (f === 'closed')).length }}
      </button>
    </div>
    <div class="flex items-center gap-3 text-primary">
      <Search v-model="query" />
      <button
        class="min-h-11 shrink-0 aria-pressed:font-bold aria-pressed:underline"
        :aria-pressed="grouped"
        @click="grouped = !grouped"
      >
        {{ t('group') }}
      </button>
      <button
        class="min-h-11 shrink-0"
        @click="paused = paused === undefined ? state.tick : undefined"
      >
        {{ t(paused === undefined ? 'pause' : 'resume') }}
      </button>
    </div>
    <div class="divide-y divide-border-light rounded-2xl bg-bg-secondary px-4">
      <p
        v-if="!rows.length"
        class="py-12 text-center"
        role="status"
      >
        {{ t('unavailable') }}
      </p>
      <template
        v-for="(r, i) in rows"
        :key="r.id"
      >
        <h3
          v-if="grouped && r.device !== rows[i - 1]?.device"
          class="py-3 font-bold text-primary"
        >
          {{ r.device }} · {{ r.ip }}
        </h3>
        <button
          class="flex min-h-[72px] w-full items-center gap-2 text-left"
          @click="inspect(r.id)"
        >
          <span class="grid min-w-0 flex-1 gap-1">
            <strong class="truncate text-[15px] font-semibold">{{ r.host }}</strong>
            <span class="truncate text-sm text-text-secondary">
              {{ grouped ? r.ip : r.device }} · {{ title(current.id) }}
            </span>
          </span>
          <span class="grid justify-items-end gap-1 text-sm">
            {{ (r.mb + (r.closed ? 0 : (paused ?? state.tick) * 0.01)).toFixed(2) }} MB
            <span class="text-xs text-text-secondary">
              {{ r.protocol }} · {{ t(r.closed ? 'closed' : 'active') }}
            </span>
          </span>
          <ChevronRightIcon class="size-4 text-text-secondary" />
        </button>
      </template>
    </div>
    <Sheet
      v-if="panel === 'session' && focused"
      :title="focused.host"
    >
      <h3 class="mb-3 text-sm text-text-secondary">{{ t('path') }} · {{ focused.protocol }}</h3>
      <ol class="ml-2 space-y-5 border-l border-border pl-4">
        <li
          v-for="item in [
            focused.device + ' · ' + focused.ip,
            'mixed-in',
            'Global → ' + title(current.id),
            focused.host + ':443',
          ]"
          :key="item"
          class="relative before:absolute before:top-1.5 before:-left-[21px] before:size-2 before:rounded-full before:bg-primary"
        >
          {{ item }}
        </li>
      </ol>
      <button
        v-if="!focused.closed"
        class="mt-6 min-h-12 w-full rounded-xl bg-danger/10 text-danger"
        @click="disconnect"
      >
        {{ t('disconnect') }}
      </button>
    </Sheet>
  </div>
</template>
