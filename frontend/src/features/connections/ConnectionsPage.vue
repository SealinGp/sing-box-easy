<script setup lang="ts">
import { vScrollActivity } from '../../shared/ui/scrollActivity'
import type { ColumnKey } from './connectionsTable'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import Tooltip from '../../shared/ui/Tooltip.vue'
import {
  InformationCircleIcon,
  WrenchScrewdriverIcon,
  PlayIcon,
  PauseIcon,
} from '@heroicons/vue/24/outline'
import ConnectionSourcePicker from './ConnectionSourcePicker.vue'
import ConnectionTableSettings from './internal/ConnectionTableSettings.vue'
import ConnectionPresentation from './internal/ConnectionPresentation.vue'
import ConnectionsFlow from './ConnectionsFlow.vue'
import { useConnectionsPage } from './useConnectionsPage'
import { computed, provide, ref, watch } from 'vue'
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import { useRoute } from 'vue-router'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import { traceKey } from './context'
import ConnectionTrace from './internal/ConnectionTrace.vue'

// Keep a frozen trace visible even after a live row closes or is filtered out.
const trace = ref<InstanceType<typeof ConnectionTrace>>()
provide(traceKey, (row, label) => trace.value?.open(row, label))

const {
  active,
  closed,
  now,
  paused,
  clearClosed,
  update,
  reset,
  settings,
  layout,
  dense,
  closeErrors,
  tableRegion,
  tab,
  TABS,
  query,
  source,
  sortKey,
  ascending,
  selectedId,
  mode,
  settingsOpen,
  settingsAnchor,
  closing,
  closingAll,
  RENDER_LIMIT,
  page,
  pool,
  devices,
  rows,
  ordered,
  drawn,
  holdOrder,
  releaseOrder,
  counts,
  knownSources,
  onSort,
  onSelect,
  closeOne,
  closeAll,
  tips,
  tipTone,
} = useConnectionsPage()
const phone = usePhoneLayout()
const route = useRoute()
const visible = useWorkspaceActive()
watch(
  [() => route.query.group, visible],
  ([group, active]) => {
    if (!phone.value || !active || route.path !== '/dashboard/connections' || group !== 'device')
      return
    mode.value = 'groups'
    tab.value = 'active'
    query.value = ''
    source.value = ''
  },
  { immediate: true },
)
const displayLayout = computed(() => (phone.value ? 'cards' : layout.value))
</script>

<template>
  <div class="mobile-connections page-shell space-y-3">
    <div class="flex flex-wrap items-center gap-2 max-md:gap-1">
      <div
        class="inline-flex gap-0.5 rounded-control bg-gray-100 p-0.5 dark:bg-gray-700/60"
        role="tablist"
        :aria-label="$t('connections.tabs.label')"
      >
        <button
          v-for="name in TABS"
          :key="name"
          type="button"
          role="tab"
          :aria-selected="tab === name"
          class="h-7 whitespace-nowrap rounded px-2.5 text-sm max-md:px-1 max-md:text-xs"
          :class="
            tab === name
              ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-gray-800 dark:text-gray-100'
              : 'text-gray-500 dark:text-gray-400'
          "
          @click="tab = name"
        >
          {{ $t(`connections.tabs.${name}`) }}
          <b class="ml-1 font-semibold tabular-nums">{{ counts[name] }}</b>
        </button>
      </div>
      <!--
        Status and caveats live behind this icon, not on a line of their own.
        A line that appears and disappears moves the whole table each time; a
        line that is always reserved spends height on being empty. The icon is
        always here, so nothing shifts — and it changes COLOUR when there is
        something that needs reading (stopped, stream dropped), because a
        tooltip nobody thinks to open is not a warning.
      -->
      <Tooltip
        class="tips relative inline-flex [&.is-warn_.tips-icon]:text-warning [&.is-error_.tips-icon]:text-danger"
        :class="`is-${tipTone}`"
        :width="352"
      >
        <template #default="{ describedBy }">
          <button
            type="button"
            class="tips-icon inline-flex size-7 max-md:size-11 items-center justify-center rounded-full text-text-secondary cursor-help transition-colors duration-150 hover:text-primary focus-visible:text-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-1 motion-reduce:transition-none"
            :aria-label="$t('connections.tips.label')"
            :aria-describedby="describedBy"
          >
            <InformationCircleIcon class="h-[18px] w-[18px]" />
          </button>
        </template>
        <template #content>
          <div class="flex flex-col gap-1.5">
            <span
              v-for="tip in tips"
              :key="tip.text"
              class="tips-line [&.is-warn]:text-warning [&.is-warn]:font-semibold [&.is-error]:text-danger [&.is-error]:font-semibold"
              :class="`is-${tip.tone}`"
            >
              {{ tip.text }}
            </span>
          </div>
        </template>
      </Tooltip>
      <input
        v-model="query"
        type="search"
        :placeholder="$t(phone ? 'common.search' : 'connections.searchPlaceholder')"
        :title="$t('connections.searchPlaceholder')"
        :aria-label="$t('connections.searchPlaceholder')"
        class="h-8 min-w-0 flex-[1_1_200px] max-md:order-2 max-md:h-11 max-md:basis-24 rounded-control border border-gray-300 bg-white px-2.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
      />
      <ConnectionSourcePicker
        class="max-md:order-1"
        v-model="source"
        :options="devices"
        :total="pool.length"
      />
      <TooltipTarget
        as="button"
        type="button"
        class="inline-flex h-8 w-8 max-md:ml-auto max-md:size-11 items-center justify-center rounded-control border border-gray-300 bg-white text-gray-700 hover:border-primary-500 hover:text-primary-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
        :aria-label="$t('connections.settings.title')"
        :text="$t('connections.settings.title')"
        @click="
          (event: MouseEvent) => {
            settingsAnchor = event.currentTarget as HTMLElement
            settingsOpen = !settingsOpen
          }
        "
      >
        <WrenchScrewdriverIcon class="h-4 w-4" />
      </TooltipTarget>
      <button
        type="button"
        class="h-8 rounded-control border px-3 text-sm font-medium max-md:size-11"
        :title="$t(paused ? 'connections.resume' : 'connections.pause')"
        :aria-label="$t(paused ? 'connections.resume' : 'connections.pause')"
        :class="
          paused
            ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
            : 'border-gray-300 bg-white text-gray-700 hover:border-primary-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
        "
        :aria-pressed="paused"
        @click="paused = !paused"
      >
        <component
          :is="paused ? PlayIcon : PauseIcon"
          class="mx-auto size-4 md:hidden"
          aria-hidden="true"
        />
        <span class="max-md:hidden">
          {{ paused ? $t('connections.resume') : $t('connections.pause') }}
        </span>
      </button>
      <button
        v-if="tab === 'closed'"
        type="button"
        class="h-8 max-md:order-3 max-md:px-2 max-md:text-xs rounded-control border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:border-primary-500 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
        :disabled="closed.length === 0"
        @click="clearClosed"
      >
        {{ $t('connections.clearClosed') }}
      </button>
      <button
        v-else
        type="button"
        class="h-8 max-md:order-3 max-md:px-2 max-md:text-xs rounded-control border border-red-400 bg-white px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-gray-800 dark:hover:bg-red-950/40"
        :disabled="active.length === 0 || closingAll"
        @click="closeAll"
      >
        {{ $t('connections.closeAll') }}
      </button>
    </div>

    <div class="flex flex-wrap items-center gap-2 max-md:gap-1">
      <div
        class="inline-flex rounded-control border border-border p-0.5"
        :aria-label="$t('connections.flow.view')"
        role="group"
      >
        <button
          v-for="view in ['groups', 'compact'] as const"
          :key="view"
          type="button"
          :aria-pressed="mode === view"
          class="rounded px-3 py-1.5 text-xs max-md:px-1"
          :class="
            mode === view
              ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
              : 'text-text-secondary'
          "
          @click="mode = view"
        >
          {{ $t(`connections.flow.${view}`) }}
        </button>
      </div>
      <ConnectionPresentation
        v-if="!phone"
        v-model:layout="displayLayout"
        v-model:dense="dense"
      />
      <label class="ml-auto flex items-center gap-2 text-xs">
        <span class="max-md:sr-only">{{ $t('connections.flow.sort') }}</span>
        <select
          :value="sortKey"
          class="max-w-36 max-md:h-11 max-md:max-w-24 max-md:px-1 max-md:text-xs rounded-control border border-border bg-bg-secondary px-2 py-1.5"
          @change="onSort(($event.target as HTMLSelectElement).value as ColumnKey)"
        >
          <option
            v-for="key in ['downRate', 'upRate', 'source', 'host', 'duration', 'start']"
            :key="key"
            :value="key"
          >
            {{ $t(`connections.columns.${key}`) }}
          </option>
        </select>
      </label>
      <TooltipTarget
        as="button"
        type="button"
        class="h-8 w-8 max-md:size-11 rounded-control border border-border"
        :aria-label="$t(ascending ? 'connections.flow.descending' : 'connections.flow.ascending')"
        :text="$t(ascending ? 'connections.flow.descending' : 'connections.flow.ascending')"
        @click="onSort(sortKey)"
      >
        {{ ascending ? '↑' : '↓' }}
      </TooltipTarget>
    </div>
    <!--
      The table scrolls INSIDE this region, sized by `useFillHeight` to the
      space left in the window — the same behaviour as the Outbounds list, so
      the toolbar stays put and only the rows move.
    -->
    <div
      ref="tableRegion"
      v-scroll-activity
      class="scroll-activity scroll-region rounded-table border border-border bg-bg-secondary"
      @pointerenter="!selectedId && holdOrder()"
      @pointerleave="!selectedId && releaseOrder()"
    >
      <ConnectionsFlow
        :mode="mode"
        :layout="layout"
        :dense="dense"
        :close-errors="closeErrors"
        :rows="drawn"
        :settings="settings"
        :selected-id="selectedId"
        :now="now"
        :closing="closing"
        @select="onSelect"
        @close="closeOne"
      />
      <p
        v-if="drawn.length === 0"
        class="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400"
      >
        {{ pool.length === 0 ? $t(`connections.empty.${tab}`) : $t('connections.noMatch') }}
      </p>
    </div>

    <div
      v-if="ordered.length > RENDER_LIMIT"
      class="flex items-center justify-center gap-3 text-xs"
    >
      <button
        type="button"
        :disabled="page === 1"
        class="rounded-control border border-border px-3 py-2 disabled:opacity-40"
        @click="page--"
      >
        {{ $t('connections.flow.previous') }}
      </button>
      <span>
        {{
          $t('connections.flow.page', {
            page,
            pages: Math.max(page, Math.ceil(ordered.length / RENDER_LIMIT)),
            total: rows.length,
          })
        }}
      </span>
      <button
        type="button"
        :disabled="page * RENDER_LIMIT >= ordered.length"
        class="rounded-control border border-border px-3 py-2 disabled:opacity-40"
        @click="page++"
      >
        {{ $t('connections.flow.next') }}
      </button>
    </div>

    <ConnectionTrace ref="trace" />
    <ConnectionTableSettings
      flow-only
      v-model:visible="settingsOpen"
      :anchor="settingsAnchor"
      :settings="settings"
      :sources="knownSources"
      @update="update"
      @reset="reset"
    />
  </div>
</template>
