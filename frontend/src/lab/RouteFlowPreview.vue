<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ProxyGroupCard from '../features/proxies/ProxyGroupCard.vue'
import TrafficFlowMap from '../features/topology/TrafficFlowMap.vue'
import Dialog from '../shared/ui/volt/Dialog.vue'
import ConnectionSourcePicker from '../features/connections/ConnectionSourcePicker.vue'
import { sourceOptions } from '../features/connections/connectionsTable'
import ConfiguredFlowMap from './ConfiguredFlowMap.vue'
import FilterResultsReveal from '../shared/ui/FilterResultsReveal.vue'
import FlowTraceResults from './FlowTraceResults.vue'
import Popover from '../shared/ui/volt/Popover.vue'
import { computed, ref, nextTick, shallowRef, onMounted, onUnmounted } from 'vue'
import { useFlowFullWindow } from '../shared/ui/useFlowFullWindow'
import { useRoute } from 'vue-router'
import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  PauseIcon,
  PlayIcon,
} from '@heroicons/vue/24/outline'
import { sampleFrame, totals } from './routeFlowSample'
import {
  projectFlows,
  linkMotion,
  type MapItem,
  type MapNode,
} from '../features/topology/flowProjection'
import { formatRate } from '../shared/flowOverlay'
import { provideProxies } from '../app/proxies'

provideProxies()
const connection = ref<number>()
const base = sampleFrame(0).map((r, id) => ({ ...r, id }))
const closed = ref(new Set<number>())
const additions = ref<(typeof base)[number][]>([])
const catalog = computed(() => [...base, ...additions.value])
const { t } = useI18n()
const openRows = computed(() => catalog.value.filter((row) => !closed.value.has(row.id)))
const route = useRoute()
const { expanded, surface, dock, dockHeight, toggleExpanded } = useFlowFullWindow()
const inspected = ref('')
const choices = ref<Record<string, string>>({})
const members = computed(() => [
  ...new Set(base.filter((row) => row.path[2] === inspected.value).map((row) => row.path[3]!)),
])
const current = computed(() => choices.value[inspected.value] ?? members.value[0])
const testingNodes = new Set<string>()
const group = computed(() => ({
  name: inspected.value,
  now: current.value ?? '',
  type:
    inspected.value === '自动选择' ? 'URLTest' : inspected.value === '直连' ? 'Direct' : 'Selector',
  switchable: switchable.value,
  delay: 0,
  members: members.value
    .map((name) => ({
      name,
      type: inspected.value === '直连' ? 'Direct' : '模拟节点',
      group: false,
      delay: 0,
    }))
    .sort((a, b) => Number(b.name === current.value) - Number(a.name === current.value)),
}))
const switchable = computed(() => inspected.value !== '自动选择' && members.value.length > 1)
function choose(node: string) {
  if (!switchable.value || current.value === node) return
  const template =
    matched.value.find((row) => row.path[2] === inspected.value) ??
    base.find((row) => row.path[2] === inspected.value)
  if (!template) return
  choices.value[inspected.value] = node
  const id = catalog.value.length
  additions.value.push({
    ...template,
    id,
    sourcePort: 55000 + id,
    path: [...template.path.slice(0, 3), node],
  })
}
function closeConnection(id: number) {
  closed.value.add(id)
  connection.value = undefined
  if (lock.value && !tracked.value) clearSelection()
  if (deviceIp.value && !devices.value.some((device) => device.ip === deviceIp.value))
    deviceIp.value = ''
}
const tick = ref(0),
  paused = ref(false),
  deviceIp = ref(''),
  domain = ref(''),
  hover = ref<MapItem>(),
  lock = ref<MapItem>()
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  timer = setInterval(() => {
    if (!paused.value && !document.hidden) tick.value++
  }, 1000)
})
onUnmounted(() => clearInterval(timer))
const rows = computed(() => [...sampleFrame(tick.value), ...additions.value])
const liveRows = computed(() => rows.value.filter((_, id) => !closed.value.has(id)))
const sum = computed(() => totals(liveRows.value))
const searching = computed(() => Boolean(deviceIp.value.trim() || domain.value.trim()))
const deviceLabels = Object.fromEntries(base.map((row) => [row.sourceIp, row.device]))
const domainMatches = computed(() =>
  openRows.value.filter((row) =>
    row.host.toLowerCase().includes(domain.value.trim().toLowerCase()),
  ),
)
const devices = computed(() =>
  sourceOptions(
    domainMatches.value.map((row) => ({ source_ip: row.sourceIp })),
    deviceLabels,
  ),
)
function selectDevice(ip: string) {
  clearSelection()
  deviceIp.value = ip
}
const found = computed(() =>
  domainMatches.value.filter((row) => !deviceIp.value || row.sourceIp === deviceIp.value),
)
const graph = computed(() => {
  const subset = expanded.value ? found.value : openRows.value
  const groups = [...new Set(subset.map((row) => row.path[2]!))]
  return projectFlows(subset, t, groups, 'tun-in', expanded.value)
})
const tracked = computed(() => {
  const item = lock.value ?? (searching.value ? undefined : hover.value)
  if (!item) return
  return (
    graph.value.nodes.find((node) => node.key === item.key) ??
    graph.value.links.find((link) => link.key === item.key)
  )
})
const matched = computed(() =>
  found.value.filter((r) => !tracked.value || tracked.value.ids.includes(r.id)),
)
const matchIds = computed(
  () =>
    new Set(
      matched.value
        .filter((r) => connection.value === undefined || r.id === connection.value)
        .map((r) => r.id),
    ),
)
const focus = computed(() => Boolean(tracked.value || searching.value))
const details = computed(() => totals(matched.value.map((r) => rows.value[r.id]!)))
const routes = computed(() => [
  ...new Set(matched.value.map((r) => r.path[1] + ' → ' + r.path[2] + ' → ' + r.path[3])),
])
const plotted = computed(() =>
  graph.value.links.map((l) => {
    const ids = l.ids.filter((i) => matchIds.value.has(i))
    const data = totals(
      (focus.value && ids.length ? ids : l.ids)
        .filter((id) => !closed.value.has(id))
        .map((i) => rows.value[i]!),
    )
    return { ...l, active: ids.length > 0, ...linkMotion(data.up, data.down) }
  }),
)
const rate = (v: number) => formatRate(v) + '/s'
const anchor = shallowRef<Element>()
const panel = ref<InstanceType<typeof Popover>>()
const result = computed(() => ({
  title: lock.value?.name || [deviceIp.value, domain.value].filter(Boolean).join(' → '),
  connections: matched.value.map(({ id }) => ({ ...rows.value[id]!, id })),
  up: details.value.up,
  down: details.value.down,
  paths: domain.value || !showConnections.value ? routes.value : [],
  list: showConnections.value,
}))
const showConnections = computed(() =>
  Boolean(searching.value || lock.value?.key.startsWith('device/')),
)
function openNode(node: MapNode, event: Event) {
  if (node.outboundGroup) {
    inspected.value = node.outboundGroup
    return
  }
  void pin(node, event)
}
async function pin(item: MapItem, event: Event) {
  if (anchor.value === event.currentTarget) {
    clear()
    return
  }
  const target = event.currentTarget as HTMLElement
  anchor.value = target

  connection.value = undefined
  if (item.key.startsWith('device/') && !item.key.includes('>')) {
    const ips = new Set(item.ids.map((id) => catalog.value[id]!.sourceIp))
    if (ips.size === 1) deviceIp.value = catalog.value[item.ids[0]!]!.sourceIp
  }
  lock.value = item
  hover.value = undefined
  await nextTick()
  panel.value?.showAt(target)
}
function clearSelection() {
  anchor.value = undefined
  connection.value = undefined
  lock.value = undefined
  hover.value = undefined
}
function dismissAnchor() {
  if (document.activeElement?.matches('input[type="search"]')) clearSelection()
  else clear()
}
function clear() {
  deviceIp.value = ''
  domain.value = ''
  clearSelection()
}
</script>
<template>
  <main
    class="min-h-dvh bg-bg-primary px-2 py-3 text-text-primary sm:px-4"
    @keydown.esc="clear"
  >
    <div
      v-if="expanded"
      ref="dock"
      aria-hidden="true"
      :style="{ height: dockHeight + 'px' }"
      class="mx-auto w-full max-w-6xl"
    />
    <Teleport
      to="body"
      :disabled="!expanded"
    >
      <section
        ref="surface"
        class="origin-top-left"
        :class="
          expanded
            ? 'fixed inset-0 z-40 overflow-auto overscroll-contain bg-bg-secondary text-text-primary'
            : 'mx-auto max-w-6xl overflow-hidden rounded-2xl border border-border bg-bg-secondary shadow-sm'
        "
        :data-full-flow="expanded || undefined"
        :role="expanded ? 'dialog' : undefined"
        :aria-modal="expanded || undefined"
        :aria-label="expanded ? t('routeFlow.title') : undefined"
      >
        <div :class="expanded ? 'sticky top-0 z-10 bg-bg-secondary' : ''">
          <header
            class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-2"
          >
            <div>
              <p class="text-xs text-text-secondary">模拟连接</p>
              <h1 class="text-base font-semibold">流量走向</h1>
            </div>
            <div class="ml-auto flex gap-3 text-[11px] text-text-secondary">
              <div
                v-for="m in [
                  { name: '下行', v: rate(sum.down) },
                  { name: '上行', v: rate(sum.up) },
                  { name: '连接', v: liveRows.length },
                ]"
                :key="m.name"
              >
                {{ m.name }}
                <b class="block text-sm tabular-nums text-text-primary">{{ m.v }}</b>
              </div>
            </div>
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
          <div class="flex flex-wrap items-center gap-2 px-3 py-2">
            <div class="grid gap-1 text-xs text-text-secondary">
              <span>设备 IP</span>
              <ConnectionSourcePicker
                :model-value="deviceIp"
                :options="devices"
                :total="domainMatches.length"
                @update:model-value="selectDevice"
              />
            </div>
            <label class="grid gap-1 text-xs text-text-secondary">
              目标域名
              <input
                v-model="domain"
                placeholder="例如 google.com"
                type="search"
                class="h-7 w-40 rounded-control border border-border bg-bg-secondary px-2.5 text-xs"
                @input="clearSelection"
              />
            </label>
            <button
              class="ml-auto inline-flex items-center gap-1 text-xs"
              :aria-pressed="paused"
              @click="paused = !paused"
            >
              <component
                :is="paused ? PlayIcon : PauseIcon"
                class="size-4"
              />
              {{ paused ? '继续模拟' : '暂停模拟' }}
            </button>
          </div>
        </div>
        <FilterResultsReveal
          :visible="searching && !anchor"
          :device="deviceIp"
        >
          <FlowTraceResults
            v-model="connection"
            v-bind="result"
            class="border-y border-border"
            @dismiss="clear"
            @close="closeConnection"
            @inspect="inspected = $event"
          />
        </FilterResultsReveal>
        <Popover
          v-if="anchor"
          :key="lock?.key"
          ref="panel"
          panel-class="w-[min(48rem,calc(100vw-2rem))]"
          content-class="p-0"
          @hide="dismissAnchor"
        >
          <FlowTraceResults
            v-model="connection"
            v-bind="result"
            @dismiss="clear"
            @close="closeConnection"
            @inspect="inspected = $event"
          />
        </Popover>
        <TrafficFlowMap
          :nodes="graph.nodes"
          :plotted="plotted"
          :paused="paused"
          :focus="focus"
          :match-ids="matchIds"
          :locked="lock?.key"
          @hover="hover = $event"
          @pin="pin"
          @node="openNode"
        />
        <Dialog
          compact-header
          :close-button-props="{ 'aria-label': '关闭' }"
          :visible="!!inspected"
          modal
          :header="'出口链路 · ' + inspected"
          class="w-[min(42rem,calc(100vw-2rem))] [&_[data-pc-section=content]]:p-2"
          @update:visible="inspected = ''"
        >
          <ProxyGroupCard
            :group="group"
            :members="group.members"
            open
            hide-header
            selection-only
            :testing="false"
            :testing-nodes="testingNodes"
            switching-to=""
            @select="choose"
          />
          <p class="mt-1.5 text-xs text-text-secondary">
            {{
              switchable
                ? '切换后以一条新模拟连接展示新出口, 已有连接保留原路径.'
                : '此组当前没有可手动切换的其他节点.'
            }}
          </p>
        </Dialog>
        <ConfiguredFlowMap v-if="route.query.view !== 'simulation'" />
      </section>
    </Teleport>
  </main>
</template>
