<script setup lang="ts">
/**
 * Runtime proxies: which node each group is using right now, how fast each
 * member last tested, and switching a selector by hand.
 *
 * This is the running process, not the config — the Outbounds page edits what
 * groups ARE; this page shows and steers what sing-box is DOING with them. A
 * switch here is never written to config.json.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useNodeQualityStore } from '../../stores/nodeQuality'
import { useI18n } from 'vue-i18n'
import { BoltIcon } from '@heroicons/vue/24/outline'
import TooltipTarget from '../../components/TooltipTarget.vue'
import ProxyGroupsSkeleton from '../../components/ProxyGroupsSkeleton.vue'
import ProxyGroupCard from '../../components/ProxyGroupCard.vue'
import { useRuntimeProxies } from '../../composables/useRuntimeProxies'
import { useNotify } from '../../composables/useNotify'
import { useServiceStore } from '../../stores/service'
import { useOutboundsStore } from '../../stores/outbounds'
import { useFocusTarget } from '../../composables/useFocusTarget'
import {
  columnCount,
  dealIntoColumns,
  visibleGroups,
  type MemberSort,
} from '../../utils/proxyGroups'

const { t } = useI18n()
const qualityStore = useNodeQualityStore()
onMounted(() => qualityStore.load())
const notify = useNotify()
const serviceStore = useServiceStore()
const running = computed(() => serviceStore.status?.status === 'running')

const {
  view,
  loading,
  error,
  testing,
  testingNodes,
  testingAll,
  switching,
  load,
  select,
  testGroup,
  testNode,
  testAll,
} = useRuntimeProxies(running, () => t('proxies.loadFailed'))

const initialLoading = computed(
  () =>
    (!serviceStore.status && !serviceStore.error) ||
    (running.value && loading.value && !view.value),
)

const query = ref('')
const sort = ref<MemberSort>('default')
const SORTS: { value: MemberSort; labelKey: string }[] = [
  { value: 'default', labelKey: 'proxies.sort.default' },
  { value: 'latency', labelKey: 'proxies.sort.latency' },
  { value: 'name', labelKey: 'proxies.sort.name' },
]

const visible = computed(() => visibleGroups(view.value?.groups ?? [], query.value, sort.value))

/**
 * Cards are laid out in independent COLUMNS, not grid rows.
 *
 * In a row-based grid every card in a row shares the row's height, so one
 * expanded card left a tall empty band under each collapsed neighbour — and
 * expanding it pushed down every card on the rows below, in all columns. With
 * columns, a card's height belongs to its own column: opening one moves only
 * the cards beneath it, and the others stay exactly where they were.
 *
 * The column count comes from the measured width, and cards are dealt
 * round-robin (see `dealIntoColumns` for why not shortest-first).
 */
const layout = ref<HTMLElement | null>(null)
const layoutWidth = ref(0)
let layoutObserver: ResizeObserver | null = null

// A watcher rather than onMounted: the element is behind a v-if and only
// exists once the groups have loaded.
watch(layout, (el) => {
  layoutObserver?.disconnect()
  layoutObserver = null
  if (!el) return
  layoutWidth.value = el.clientWidth
  layoutObserver = new ResizeObserver((entries) => {
    layoutWidth.value = entries[0]?.contentRect.width ?? 0
  })
  layoutObserver.observe(el)
})
onBeforeUnmount(() => layoutObserver?.disconnect())

const columns = computed(() => dealIntoColumns(visible.value, columnCount(layoutWidth.value)))

/**
 * Which cards are expanded, remembered per browser.
 *
 * `null` means "never chosen": selectors open (they are the ones with something
 * to click) and automatic groups closed. Once the operator touches any card the
 * explicit set takes over, so a card they closed does not reopen on reload.
 */
const OPEN_KEY = 'sbe-proxies-open'
const readOpen = (): Set<string> | null => {
  try {
    const raw = localStorage.getItem(OPEN_KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : null
  } catch {
    return null
  }
}
const openSet = ref<Set<string> | null>(readOpen())

// A link from a connection's exit chain lands on one card (`?focus=`). That
// card opens regardless of what was remembered: arriving at a collapsed strip
// of latency blocks would answer "which group?" and nothing else.
const { focus, isFocused } = useFocusTarget(() => (view.value?.groups.length ?? 0) > 0)
const focusIsGroup = computed(
  () => view.value?.groups.some((group) => isFocused(group.name)) ?? false,
)
const focusedMemberGroups = computed(
  () =>
    new Set(
      (view.value?.groups ?? [])
        .filter(
          (group) => !focusIsGroup.value && group.members.some((member) => isFocused(member.name)),
        )
        .map((group) => group.name),
    ),
)
const focusUnavailable = computed(
  () =>
    focus.value &&
    view.value &&
    !view.value.groups.some((group) => isFocused(group.name)) &&
    !focusedMemberGroups.value.size,
)

const isOpen = (name: string, switchable: boolean) =>
  isFocused(name) ||
  focusedMemberGroups.value.has(name) ||
  (openSet.value ? openSet.value.has(name) : switchable)

/**
 * Groups the node-rules engine generates. They are edited on the Node Rules
 * page, not here and not in the outbound form, so their cards link there.
 * Config data on a runtime page: a failure just means no links.
 */
const outboundsStore = useOutboundsStore()
const managed = computed(() => new Set(outboundsStore.managedTags))
outboundsStore.fetchOutbounds().catch(() => undefined)

const currentOpen = (): Set<string> =>
  new Set(
    (view.value?.groups ?? [])
      .filter((group) => isOpen(group.name, group.switchable))
      .map((group) => group.name),
  )

watch(openSet, (value) => {
  if (!value) return
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify([...value]))
  } catch {
    // Private mode or a full quota: the page works, it just forgets.
  }
})

const toggle = (name: string) => {
  const next = currentOpen()
  if (next.has(name)) next.delete(name)
  else next.add(name)
  openSet.value = next
}

const allOpen = computed(() => {
  const groups = view.value?.groups ?? []
  return groups.length > 0 && groups.every((group) => isOpen(group.name, group.switchable))
})

// A bulk view change should not animate the height of every long column.
const bulkLayout = ref(false)
let bulkFrame = 0
onBeforeUnmount(() => cancelAnimationFrame(bulkFrame))
const toggleAll = async () => {
  cancelAnimationFrame(bulkFrame)
  bulkLayout.value = true
  openSet.value = allOpen.value
    ? new Set()
    : new Set((view.value?.groups ?? []).map((group) => group.name))
  await nextTick()
  bulkFrame = requestAnimationFrame(() => {
    bulkFrame = requestAnimationFrame(() => {
      bulkLayout.value = false
    })
  })
}

const switchingTo = (group: string) => {
  const [g, name] = switching.value.split('\u0000')
  return g === group ? (name ?? '') : ''
}

const onSelect = async (group: string, name: string) => {
  try {
    await select(group, name)
  } catch (err) {
    notify.apiError(err, t('proxies.selectFailed'))
    void load(true)
  }
}

const onTest = async (group: string) => {
  try {
    await testGroup(group)
    void load(true)
  } catch (err) {
    notify.apiError(err, t('proxies.testFailed'))
  }
}

const onTestNode = async (name: string) => {
  try {
    await testNode(name)
    // A group whose current node resolves THROUGH this one (nested groups)
    // only learns the new figure from the server.
    if (testingNodes.value.size === 0) void load(true)
  } catch (err) {
    notify.apiError(err, t('proxies.testFailed'))
  }
}

const onTestAll = async () => {
  try {
    await testAll()
  } catch (err) {
    notify.apiError(err, t('proxies.testFailed'))
  }
}
</script>

<template>
  <div class="page-shell space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <input
        v-model="query"
        type="search"
        :placeholder="$t('proxies.searchPlaceholder')"
        :aria-label="$t('proxies.searchPlaceholder')"
        class="h-8 min-w-0 flex-[1_1_200px] rounded-control border border-gray-300 bg-white px-2.5 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
      />
      <select
        v-model="sort"
        :aria-label="$t('proxies.sort.label')"
        class="h-8 rounded-control border border-gray-300 bg-white px-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
      >
        <option
          v-for="option in SORTS"
          :key="option.value"
          :value="option.value"
        >
          {{ $t(option.labelKey) }}
        </option>
      </select>
      <TooltipTarget
        as="button"
        type="button"
        class="inline-flex size-9 items-center justify-center rounded-control border border-border bg-bg-secondary text-text-primary hover:text-primary-600 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
        :disabled="!view || testingAll || testing.size > 0 || testingNodes.size > 0"
        :aria-label="$t('proxies.testAll')"
        :aria-busy="testingAll"
        :text="testingAll ? $t('proxies.testing') : $t('proxies.testAll')"
        @click="onTestAll"
      >
        <BoltIcon
          class="size-4"
          aria-hidden="true"
        />
      </TooltipTarget>
      <button
        type="button"
        class="h-8 rounded-control border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:border-primary-500 hover:text-primary-700 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300"
        :disabled="!view"
        @click="toggleAll"
      >
        {{ allOpen ? $t('proxies.collapseAll') : $t('proxies.expandAll') }}
      </button>
    </div>

    <p
      v-if="view"
      class="text-xs"
      :class="
        view.selection_persisted
          ? 'text-gray-500 dark:text-gray-400'
          : 'text-amber-600 dark:text-amber-400'
      "
    >
      {{ view.selection_persisted ? $t('proxies.persisted') : $t('proxies.notPersisted') }}
    </p>

    <ProxyGroupsSkeleton v-if="initialLoading" />

    <div
      v-else-if="!running"
      class="rounded-surface border border-dashed border-gray-300 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400"
    >
      {{ $t('proxies.stopped') }}
    </div>

    <div
      v-else-if="error && !view"
      class="rounded-surface border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
    >
      <p>{{ error }}</p>
      <button
        type="button"
        class="mt-1 text-xs underline"
        @click="load()"
      >
        {{ $t('proxies.retry') }}
      </button>
    </div>

    <template v-else-if="view">
      <p
        v-if="error"
        class="text-xs text-red-600 dark:text-red-400"
      >
        {{ error }}
      </p>
      <p
        v-if="focusUnavailable"
        role="status"
        class="rounded-control border border-border bg-bg-secondary px-3 py-2 text-sm text-text-secondary"
      >
        {{ $t('proxies.focusUnavailable', { name: focus }) }}
        <RouterLink
          to="/dashboard/outbounds/list"
          class="ml-1 text-primary-600 underline"
        >
          {{ $t('proxies.viewOutbounds') }}
        </RouterLink>
      </p>
      <div
        v-if="visible.length === 0"
        class="rounded-surface border border-dashed border-gray-300 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400"
      >
        {{ view.groups.length === 0 ? $t('proxies.noGroups') : $t('proxies.noMatch') }}
      </div>
      <div
        v-else
        ref="layout"
        class="proxy-groups flex items-start gap-3"
        :class="{ 'bulk-layout': bulkLayout }"
      >
        <div
          v-for="(column, index) in columns"
          :key="index"
          class="flex min-w-0 flex-1 basis-0 flex-col gap-3"
        >
          <ProxyGroupCard
            @automatic-changed="load"
            v-for="entry in column"
            :key="entry.group.name"
            :group="entry.group"
            :members="entry.members"
            :member-sort="sort"
            :open="isOpen(entry.group.name, entry.group.switchable)"
            :testing="testingAll || testing.has(entry.group.name)"
            :testing-nodes="testingNodes"
            :switching-to="switchingTo(entry.group.name)"
            :managed="managed.has(entry.group.name)"
            :focused-node="focusIsGroup ? '' : focus"
            :class="{ 'focus-target': isFocused(entry.group.name), 'bulk-layout': bulkLayout }"
            @toggle="toggle(entry.group.name)"
            @test="onTest(entry.group.name)"
            @test-node="onTestNode"
            @select="(name) => onSelect(entry.group.name, name)"
          />
        </div>
      </div>
    </template>
  </div>
</template>
