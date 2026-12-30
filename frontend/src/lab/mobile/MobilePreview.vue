<script setup lang="ts">
import { computed, provide, ref, watch, nextTick } from 'vue'
import {
  ChartBarIcon,
  ServerStackIcon,
  ArrowsRightLeftIcon,
  QueueListIcon,
  EllipsisHorizontalCircleIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ArrowPathIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  AdjustmentsHorizontalIcon,
} from '@heroicons/vue/24/outline'
import { initial, createMobile, key, tabs, management, modes, type Page } from './useMobile'
import Sheet from './Sheet.vue'
import Overview from './Overview.vue'
import Proxies from './Proxies.vue'
import Connections from './Connections.vue'
import Logs from './Logs.vue'
import Config from './Config.vue'
const lab = createMobile()
provide(key, lab)
const { state, page, panel, t, show, close, go } = lab
const icons = [
  ChartBarIcon,
  ServerStackIcon,
  ArrowsRightLeftIcon,
  QueueListIcon,
  EllipsisHorizontalCircleIcon,
]
const configIcons = [ArrowDownTrayIcon, ArrowUpTrayIcon, ArrowPathIcon]
const section = computed(() => tabs.find((p) => p === page.value) ?? 'more')
const pages = {
  overview: Overview,
  proxies: Proxies,
  connections: Connections,
  logs: Logs,
  inbounds: Config,
  outbounds: Config,
  subscriptions: Config,
}
const content = ref<HTMLElement>()
const offsets = new Map<Page, number>()
const width = ref(402)
const generation = ref(0)
function reset() {
  Object.assign(state, initial())
  offsets.clear()
  generation.value++
  close()
}
watch(page, async (p, old) => {
  offsets.set(old, content.value?.scrollTop ?? 0)
  await nextTick()
  if (content.value) content.value.scrollTop = offsets.get(p) ?? 0
})
function back() {
  if (history.state?.back?.startsWith('/lab/mobile')) history.back()
  else void go('more')
}
</script>
<template>
  <div class="flex min-h-dvh items-center justify-center gap-14 bg-bg-primary text-text-primary">
    <aside class="hidden w-60 space-y-4 lg:block">
      <div class="flex items-center gap-3 text-xl font-bold">
        <img
          src="/logo.svg"
          class="size-9"
          alt=""
        />
        sing-box-easy
      </div>
      <p class="text-sm text-text-secondary">{{ t('example') }}</p>
      <div
        :aria-label="t('width')"
        role="group"
        class="grid grid-cols-3 rounded-xl bg-bg-tertiary p-1"
      >
        <button
          v-for="size in [375, 402, 440]"
          :key="size"
          :aria-pressed="width === size"
          class="h-11 rounded-lg aria-pressed:bg-bg-secondary"
          @click="width = size"
        >
          {{ size }}
        </button>
      </div>
      <button
        v-for="p in [...tabs, ...management]"
        :key="p"
        class="block w-full rounded-xl px-4 py-2 text-left aria-current:bg-bg-secondary"
        :aria-current="page === p ? 'page' : undefined"
        @click="go(p)"
      >
        {{ t(p) }}
      </button>
    </aside>
    <section
      data-mobile-frame
      :style="{ '--phone': width + 'px' }"
      :lang="state.english ? 'en' : 'zh-Hans'"
      class="font-['PingFang_SC',-apple-system,BlinkMacSystemFont,'Helvetica_Neue',sans-serif] flex h-dvh w-full flex-col overflow-hidden bg-bg-primary text-base tabular-nums lg:h-[min(860px,94dvh)] lg:w-(--phone) lg:relative lg:rounded-[36px] lg:ring-4 lg:ring-primary-900 lg:shadow-2xl [&_button]:touch-manipulation [&_button]:cursor-pointer [&_button]:active:opacity-65 [&_button]:disabled:opacity-50 [&_input]:text-[16px]! [&_select]:px-3! [&_select]:text-[16px]! [&_textarea]:text-[16px]!"
    >
      <header class="flex shrink-0 items-center gap-2 px-4 pt-[env(safe-area-inset-top)]">
        <button
          v-if="page !== section"
          :aria-label="t('back')"
          :title="t('back')"
          class="-ml-3 grid size-11 place-items-center"
          @click="back"
        >
          <ChevronLeftIcon class="size-6" />
        </button>
        <img
          v-else
          src="/logo.svg"
          alt=""
          class="size-7"
        />
        <h1 class="grow py-3 text-[23px] font-bold tracking-tight">{{ t(page) }}</h1>
        <span
          v-if="page === 'overview'"
          class="flex items-center gap-1.5 text-sm font-medium"
          :class="state.mode === 'normal' ? 'text-success' : 'text-warning'"
        >
          <span class="size-2 rounded-full bg-current" />
          {{ t(state.mode === 'normal' ? 'running' : state.mode) }}
        </span>
        <button
          class="-mr-1 flex min-h-11 items-center gap-1 px-1 text-sm text-text-secondary"
          @click="show('settings')"
        >
          <AdjustmentsHorizontalIcon class="size-5" />
          {{ t('sample') }}
        </button>
      </header>
      <main
        ref="content"
        class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6"
      >
        <div
          v-if="page === 'more'"
          class="space-y-4 pt-2"
        >
          <h2 class="font-medium text-text-secondary">{{ t('config') }}</h2>
          <div class="divide-y divide-border-light rounded-2xl bg-bg-secondary px-4">
            <button
              v-for="(p, i) in management"
              :key="p"
              class="flex min-h-16 w-full items-center gap-3 text-lg font-semibold"
              @click="go(p)"
            >
              <component
                :is="configIcons[i]"
                class="size-6 text-primary"
              />
              {{ t(p) }}
              <span class="ml-auto text-base font-normal text-text-secondary">
                {{ state.items.filter((r) => r.kind === p).length }}
              </span>
              <ChevronRightIcon class="size-4" />
            </button>
          </div>
          <button
            class="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-bg-secondary px-4"
            @click="show('settings')"
          >
            <AdjustmentsHorizontalIcon class="size-6" />
            {{ t('settings') }}
          </button>
        </div>
        <div
          v-else-if="state.mode !== 'normal'"
          class="grid min-h-80 place-content-center gap-4 text-center"
          role="status"
        >
          <span :class="{ 'motion-safe:animate-pulse': state.mode === 'loading' }">
            {{ t(state.mode) }}
          </span>
          <button
            class="min-h-11 rounded-xl bg-bg-secondary px-6 text-primary"
            @click="state.mode = 'normal'"
          >
            {{ t('retry') }}
          </button>
        </div>
        <KeepAlive :key="generation">
          <component
            v-if="page !== 'more' && state.mode === 'normal'"
            :is="pages[page]"
            :key="page"
          />
        </KeepAlive>
      </main>
      <nav
        class="grid shrink-0 grid-cols-5 border-t border-border-light bg-bg-secondary px-1 pt-1 pb-[max(5px,env(safe-area-inset-bottom))]"
      >
        <button
          v-for="(p, i) in tabs"
          :key="p"
          class="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[12px]"
          :class="section === p ? 'font-bold text-primary' : 'text-text-secondary'"
          :aria-current="section === p ? 'page' : undefined"
          @click="go(p)"
        >
          <span
            class="grid h-8 w-14 place-items-center rounded-full"
            :class="{ 'bg-primary/12': section === p }"
          >
            <component
              :is="icons[i]"
              class="size-6"
              :stroke-width="section === p ? 2 : 1.6"
            />
          </span>
          {{ t(p) }}
        </button>
      </nav>
      <Sheet
        v-if="panel === 'settings'"
        :title="t('settings')"
      >
        <p class="mb-4 text-sm text-text-secondary">{{ t('example') }}</p>
        <div class="mb-4 flex flex-wrap gap-2">
          <button
            v-for="mode in modes"
            :key="mode"
            :aria-pressed="state.mode === mode"
            class="min-h-11 rounded-xl bg-bg-tertiary px-3 aria-pressed:bg-primary aria-pressed:text-on-primary"
            @click="state.mode = mode"
          >
            {{ t(mode) }}
          </button>
        </div>
        <label class="flex min-h-12 items-center justify-between">
          {{ t('simulate') }}
          <input
            v-model="state.failNext"
            type="checkbox"
            class="size-5"
          />
        </label>
        <button
          class="flex min-h-12 w-full items-center justify-between"
          @click="state.english = !state.english"
        >
          {{ t('language') }}
          <span>{{ state.english ? '简体中文' : 'English' }}</span>
        </button>
        <button
          class="min-h-12 w-full text-danger"
          @click="reset"
        >
          {{ t('reset') }}
        </button>
      </Sheet>
    </section>
  </div>
</template>
