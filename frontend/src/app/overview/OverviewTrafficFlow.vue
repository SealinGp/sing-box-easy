<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from '@heroicons/vue/24/outline'
import { useFlowFullWindow } from '../../shared/ui/useFlowFullWindow'
import { useI18n } from 'vue-i18n'
import { useConnectionsPage } from '../../features/connections/useConnectionsPage'
import { useConnectionContext } from '../../features/connections/context'
import { useServiceStore } from '../../features/service/store'
import {
  projectFlows,
  linkMotion,
  type MapItem,
  type MapNode,
} from '../../features/topology/flowProjection'
import { sourceOptions } from '../../features/connections/connectionsTable'
import { formatRate } from '../../shared/flowOverlay'
import { displayName } from '../../shared/outboundName'
import TrafficFlowMap from '../../features/topology/TrafficFlowMap.vue'
import ConnectionsFlow from '../../features/connections/ConnectionsFlow.vue'
import FilterResultsReveal from '../../shared/ui/FilterResultsReveal.vue'
import ConnectionSourcePicker from '../../features/connections/ConnectionSourcePicker.vue'
import ConnectionScrollArea from '../../features/connections/ConnectionScrollArea.vue'
import ProxyLink from '../../shared/ui/ProxyLink.vue'
import ProxyInspector from '../../features/proxies/ProxyInspector.vue'
import Popover from '../../shared/ui/volt/Popover.vue'
import RouteTopologyCard from './RouteTopologyCard.vue'

const { t } = useI18n()
const {
  active,
  closed,
  now,
  paused,
  settings,
  selectedId,
  closeOne,
  closing,
  closeErrors,
  connecting,
  error,
} = useConnectionsPage()
import { livePaths } from './livePaths'
import { inject } from 'vue'
const samples = inject(livePaths, null)
watch(active, (rows) => {
  if (samples) samples.value = rows
})
onBeforeUnmount(() => {
  if (samples) samples.value = []
})
const service = useServiceStore()
onMounted(() => service.startPolling())
onBeforeUnmount(() => service.stopPolling())
const { isGroup } = useConnectionContext()
const device = ref('')
const domain = ref('')
const locked = ref('')
const hovered = ref('')
const popover = ref<InstanceType<typeof Popover>>()
const inspector = ref<InstanceType<typeof ProxyInspector>>()
const inspected = ref('')
const inspectedTag = ref('')
const configOpen = ref(false)
const { expanded, surface, dock, dockHeight, toggleExpanded } = useFlowFullWindow()
const filterActive = computed(() => Boolean(device.value || domain.value.trim()))
const domainRows = computed(() =>
  active.value.filter((row) =>
    (row.host || row.destination_ip).toLowerCase().includes(domain.value.trim().toLowerCase()),
  ),
)
const devices = computed(() => sourceOptions(domainRows.value, settings.value.labels))
const positions = computed(() => new Map(active.value.map((row, index) => [row.id, index])))
const graph = computed(() => {
  const groups = new Set<string>(),
    inbounds = new Set<string>()
  const subset =
    expanded.value && filterActive.value
      ? domainRows.value.filter((row) => !device.value || row.source_ip === device.value)
      : active.value
  const data = subset.map((r) => {
    const target = r.chains[0] || '—'
    groups.add(target)
    if (r.inbound) inbounds.add(r.inbound)
    return {
      id: positions.value.get(r.id)!,
      device: r.source_ip,
      up: r.up_rate,
      down: r.down_rate,
      path: [r.source_ip, r.rule, target, r.chains.at(-1) || '—'],
    }
  })
  const g = projectFlows(data, t, [...groups].sort(), [...inbounds].join(', '), expanded.value)
  for (const node of g.nodes) {
    // Empty chains use an em dash as their diagram label.
    if (!node.ids.some((id) => active.value[id]?.chains.length)) node.proxyTag = undefined
    if (node.key.startsWith('device/')) node.name = settings.value.labels[node.name] || node.name
    if (node.key.startsWith('exit/')) node.name = displayName(node.name)
    if (node.outboundGroup && !isGroup(node.outboundGroup)) node.outboundGroup = undefined
  }
  return g
})
const byKey = computed(
  () =>
    new Map<string, MapItem>(
      [...graph.value.nodes, ...graph.value.links].map((item) => [item.key, item]),
    ),
)
const tracked = computed(() =>
  byKey.value.get(locked.value || (filterActive.value ? '' : hovered.value)),
)
const matching = computed(() => {
  if (locked.value && !tracked.value) return []
  const ids = tracked.value ? new Set(tracked.value.ids) : null
  return domainRows.value.filter(
    (row) =>
      (!device.value || device.value === row.source_ip) &&
      (!ids || ids.has(positions.value.get(row.id)!)),
  )
})
const matchIds = computed(
  () =>
    new Set(
      matching.value
        .filter((row) => !selectedId.value || row.id === selectedId.value)
        .map((row) => positions.value.get(row.id)!),
    ),
)
const focus = computed(() => Boolean(filterActive.value || tracked.value))
const plotted = computed(() =>
  graph.value.links.map((link) => {
    let up = 0,
      down = 0,
      activeLink = false
    for (const id of link.ids) {
      if (!matchIds.value.has(id)) continue
      activeLink = true
      const row = active.value[id]!
      up += row.up_rate
      down += row.down_rate
    }
    return { ...link, active: activeLink, ...linkMotion(up, down) }
  }),
)
const totals = computed(() =>
  active.value.reduce((a, r) => ({ up: a.up + r.up_rate, down: a.down + r.down_rate }), {
    up: 0,
    down: 0,
  }),
)
const limit = ref(60)
const visibleRows = computed(() => {
  const rows = matching.value.slice(0, limit.value)
  if (selectedId.value && !rows.some((r) => r.id === selectedId.value)) {
    const held =
      matching.value.find((r) => r.id === selectedId.value) ??
      closed.value.find((r) => r.id === selectedId.value)
    if (held) rows.push(held)
  }
  return rows
})
function resetRows() {
  selectedId.value = ''
  limit.value = 60
}
watch([domain, device, locked], resetRows, { flush: 'sync' })
function unlock() {
  locked.value = ''
  hovered.value = ''
}
function clear() {
  unlock()
  domain.value = ''
  device.value = ''
  resetRows()
}
async function pin(item: MapItem, e: Event) {
  if (locked.value === item.key) {
    popover.value?.hide()
    return
  }
  const anchor = e.currentTarget as HTMLElement
  locked.value = item.key
  if (item.key.startsWith('device/') && !item.key.includes('>')) {
    const ips = new Set(item.ids.map((id) => active.value[id]!.source_ip))
    if (ips.size === 1) device.value = active.value[item.ids[0]!]!.source_ip
  }
  await nextTick()
  popover.value?.showAt(anchor)
}
async function openNode(node: MapNode, e: Event) {
  if (!node.outboundGroup) {
    await pin(node, e)
    return
  }
  inspected.value = node.outboundGroup
  inspectedTag.value = node.proxyTag ?? node.outboundGroup
  const anchor = e.currentTarget as HTMLElement
  await nextTick()
  inspector.value?.showAt(anchor)
}
function toggleConfig(e: Event) {
  configOpen.value = (e.currentTarget as HTMLDetailsElement).open
}
</script>
<template>
  <section class="overview-card-frame rounded-surface bg-bg-secondary shadow-surface">
    <div
      v-if="expanded"
      ref="dock"
      aria-hidden="true"
      :style="{ height: dockHeight + 'px' }"
    />
    <Teleport
      to="body"
      :disabled="!expanded"
    >
      <div
        ref="surface"
        class="origin-top-left"
        :class="
          expanded
            ? 'fixed inset-0 z-40 overflow-auto overscroll-contain bg-bg-secondary p-3'
            : 'overview-card-body overflow-auto p-3'
        "
        :data-full-flow="expanded || undefined"
        :role="expanded ? 'dialog' : undefined"
        :aria-modal="expanded || undefined"
        :aria-label="expanded ? t('routeFlow.title') : undefined"
      >
        <div :class="expanded ? 'sticky -top-3 z-10 bg-bg-secondary py-1' : ''">
          <header class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-base font-semibold">{{ t('routeFlow.title') }}</h3>
            <span class="ml-auto text-xs tabular-nums">
              ↓ {{ formatRate(totals.down) }}/s · ↑ {{ formatRate(totals.up) }}/s ·
              {{ t('routeFlow.live.connections', { n: active.length }) }}
            </span>
            <button
              data-flow-expand
              type="button"
              class="icon-action"
              :aria-label="t(expanded ? 'routeFlow.fullWindow.exit' : 'routeFlow.fullWindow.enter')"
              :title="t(expanded ? 'routeFlow.fullWindow.exit' : 'routeFlow.fullWindow.enter')"
              :aria-pressed="expanded"
              @click="toggleExpanded"
            >
              <component
                :is="expanded ? ArrowsPointingInIcon : ArrowsPointingOutIcon"
                class="size-4"
              />
            </button>
          </header>
          <div class="my-2 flex flex-wrap items-center gap-2">
            <ConnectionSourcePicker
              v-model="device"
              :options="devices"
              :total="domainRows.length"
            />
            <input
              v-model="domain"
              type="search"
              :aria-label="t('routeFlow.live.filterHost')"
              :placeholder="t('routeFlow.live.filterHost')"
              class="h-8 w-40 rounded-control border border-border bg-bg-secondary px-2.5 text-xs"
            />
            <button
              v-if="active.length || paused"
              class="ml-auto text-xs"
              :aria-pressed="paused"
              @click="paused = !paused"
            >
              {{ t(paused ? 'connections.resume' : 'connections.pause') }}
            </button>
          </div>
        </div>
        <p
          v-if="!active.length || error"
          class="py-3 text-xs text-text-secondary"
          role="status"
        >
          {{
            error ||
            t(
              service.status?.status !== 'running'
                ? 'connections.stopped'
                : connecting
                  ? 'connections.connecting'
                  : 'connections.empty.active',
            )
          }}
        </p>
        <FilterResultsReveal
          :visible="filterActive && !locked"
          :device="device"
        >
          <div class="border-y border-border py-2">
            <div class="flex items-center justify-between text-xs">
              <span>{{ t('routeFlow.live.connections', { n: matching.length }) }}</span>
              <button @click="clear">{{ t('common.clear') }}</button>
            </div>
            <ConnectionScrollArea>
              <ConnectionsFlow
                :rows="visibleRows"
                layout="list"
                dense
                mode="compact"
                :settings="settings"
                :selected-id="selectedId"
                :closing="closing"
                :now="now"
                :close-errors="closeErrors"
                @select="(id) => (selectedId = selectedId === id ? '' : id)"
                @close="closeOne"
              />
              <button
                v-if="matching.length > limit"
                class="p-2 text-xs text-primary"
                @click="limit += 60"
              >
                + {{ Math.min(60, matching.length - limit) }}
              </button>
            </ConnectionScrollArea>
          </div>
        </FilterResultsReveal>
        <TrafficFlowMap
          v-if="active.length"
          :nodes="graph.nodes"
          :plotted="plotted"
          :paused="paused"
          :focus="focus"
          :match-ids="matchIds"
          :locked="locked"
          @hover="hovered = $event?.key || ''"
          @pin="pin"
          @node="openNode"
        />
        <Popover
          ref="popover"
          panel-class="w-[min(48rem,calc(100vw-2rem))]"
          content-class="p-2"
          @hide="unlock"
        >
          <strong class="text-xs">
            <ProxyLink
              v-if="tracked && 'proxyTag' in tracked && typeof tracked.proxyTag === 'string'"
              :tag="tracked.proxyTag"
              @click="popover?.hide()"
            >
              {{ tracked.name }}
            </ProxyLink>
            <template v-else>{{ tracked?.name }}</template>
            · {{ t('routeFlow.live.connections', { n: matching.length }) }}
          </strong>
          <ConnectionScrollArea>
            <ConnectionsFlow
              :rows="visibleRows"
              layout="list"
              dense
              mode="compact"
              :settings="settings"
              :selected-id="selectedId"
              :closing="closing"
              :now="now"
              :close-errors="closeErrors"
              @select="(id) => (selectedId = selectedId === id ? '' : id)"
              @close="closeOne"
            />
            <button
              v-if="matching.length > limit"
              class="p-2 text-xs text-primary"
              @click="limit += 60"
            >
              + {{ Math.min(60, matching.length - limit) }}
            </button>
          </ConnectionScrollArea>
        </Popover>
        <ProxyInspector
          ref="inspector"
          external
          :name="inspected"
          :focus-tag="inspectedTag"
        />
        <details
          class="mt-2 border-t border-border"
          @toggle="toggleConfig"
        >
          <summary class="cursor-pointer py-2 text-xs">{{ t('route.rules.title') }}</summary>
          <RouteTopologyCard v-if="configOpen" />
        </details>
      </div>
    </Teleport>
  </section>
</template>
