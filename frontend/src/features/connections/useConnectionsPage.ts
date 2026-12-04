import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConnectionPresentation } from './useConnectionPresentation'
import { useDeviceLabelsStore } from '../../stores/deviceLabels'
import { apiErrorMessage } from '../../utils/apiErrorMessage'
import { connectionView } from './connectionFlow'
import { useConnections } from './useConnections'
import { useConnectionLinks } from './useConnectionLinks'
import { useFillHeight } from '../../composables/useFillHeight'
import { useConnectionTableSettings } from './useConnectionTableSettings'
import { useConfirm } from '../../composables/useConfirm'
import { useNotify } from '../../composables/useNotify'
import { closeConnection, closeAllConnections } from './client'
import { useServiceStore } from '../../stores/service'
import {
  CLOSED_LIMIT,
  NUMERIC_COLUMNS,
  poolFor,
  sourceOptions,
  viewRows,
  type ColumnKey,
  type ConnectionTab,
  type TrackedConnection,
} from './connectionsTable'

export function useConnectionsPage() {
  /**
   * Live connections of the running sing-box: who is talking to what, through
   * which rule and exit, and how fast — with the means to end one.
   *
   * The totals (speed, connection count, memory) are NOT here: they are a
   * summary of the system, and live on the Overview in `ConnectionsOverviewCard`
   * with their history. This page is the list.
   *
   * The Overview diagram answers "is my config doing what I meant" in aggregate;
   * this is the same data one connection at a time, for chasing a single device
   * or a single site.
   */

  const { t } = useI18n()
  const notify = useNotify()
  const { confirm } = useConfirm()
  const serviceStore = useServiceStore()
  const running = computed(() => serviceStore.status?.status === 'running')

  const { active, closed, totals, now, error, connecting, paused, clearClosed } = useConnections(
    running,
    () => t('connections.streamFailed'),
  )

  // What a connection's details may link to (proxy groups, rule sets). Loaded
  // once per visit here, not by each expanded row.
  useConnectionLinks().refresh()
  const { settings: localSettings, update, reset } = useConnectionTableSettings()
  const deviceLabels = useDeviceLabelsStore()
  void deviceLabels.load().catch(() => undefined)
  const settings = computed(() => ({
    ...localSettings.value,
    labels: { ...localSettings.value.labels, ...deviceLabels.labels },
  }))
  const { layout, dense } = useConnectionPresentation()
  const closeErrors = ref<Record<string, string>>({})

  const tableRegion = ref<HTMLElement | null>(null)
  useFillHeight(tableRegion, ref(false))

  const tab = ref<ConnectionTab>('active')
  const TABS: ConnectionTab[] = ['active', 'closed', 'all']
  const query = ref('')
  const source = ref('')
  const sortKey = ref<ColumnKey>('downRate')
  const ascending = ref(false)
  const selectedId = ref('')
  // A connection ending must not destroy a proxy card being inspected/switched.
  // Keep its final snapshot until the person closes the details or changes view.
  const retainedDetail = shallowRef<TrackedConnection | null>(null)
  watch([selectedId, active, closed], () => {
    if (!selectedId.value) {
      retainedDetail.value = null
      return
    }
    const latest =
      active.value.find((row) => row.id === selectedId.value) ??
      closed.value.find((row) => row.id === selectedId.value)
    if (latest) retainedDetail.value = latest
    else if (retainedDetail.value?.id === selectedId.value && !retainedDetail.value.closed) {
      retainedDetail.value = {
        ...retainedDetail.value,
        closed: true,
        closedAt: now.value,
        up_rate: 0,
        down_rate: 0,
      }
    }
  })
  function readView() {
    try {
      return connectionView(localStorage.getItem('sbe-connections-view'))
    } catch {
      return connectionView(null)
    }
  }
  const mode = ref(readView())
  watch(mode, (value) => {
    try {
      localStorage.setItem('sbe-connections-view', value)
    } catch {
      /* Optional preference. */
    }
  })
  const settingsOpen = ref(false)
  const settingsAnchor = ref<HTMLElement | null>(null)
  const closing = ref<ReadonlySet<string>>(new Set())
  const closingAll = ref(false)

  /**
   * Rows drawn at once. A router with a few thousand connections would otherwise
   * rebuild tens of thousands of cells every second; the sort puts the rows that
   * matter first, and the footer says how many were left out.
   */
  const RENDER_LIMIT = 60
  const page = ref(1)

  const pool = computed(() => poolFor(tab.value, active.value, closed.value))
  const devices = computed(() => {
    const options = sourceOptions(pool.value, settings.value.labels)
    const retained = selectedId.value ? retainedDetail.value : null
    if (retained && !options.some((option) => option.ip === retained.source_ip)) {
      options.push({
        ip: retained.source_ip,
        label: settings.value.labels[retained.source_ip] || retained.source_ip,
        count: 0,
      })
    }
    return options
  })

  // A device whose connections all ended leaves the filter pointing at nothing,
  // which would read as an empty table with no visible reason.
  watch(devices, (options) => {
    if (source.value && !options.some((option) => option.ip === source.value)) source.value = ''
  })

  const rows = computed(() =>
    viewRows(active.value, closed.value, {
      tab: tab.value,
      query: query.value,
      source: source.value,
      sortKey: sortKey.value,
      ascending: ascending.value,
      labels: settings.value.labels,
      now: now.value,
    }),
  )
  /**
   * While a row's details are open, the order is HELD.
   *
   * The table re-sorts every second — by download rate, by default — so an open
   * row would otherwise slide up and down the list with its details attached,
   * and the thing being read would keep moving out from under the eye. Values
   * still update in place; only positions are frozen. Connections that arrive
   * meanwhile are appended in their sorted order, and closing the details (or
   * changing the sort, tab or filter) releases the hold. Nothing announces the
   * hold: a note appearing above the table would itself shift every row, which
   * is the very thing being prevented.
   */
  const heldOrder = ref<Map<string, number> | null>(null)

  const ordered = computed(() => {
    const retained = retainedDetail.value
    const visible =
      retained?.closed && !rows.value.some((row) => row.id === retained.id)
        ? [...rows.value, retained]
        : rows.value
    const held = heldOrder.value
    if (!held) return visible
    const position = (id: string) => held.get(id) ?? Number.MAX_SAFE_INTEGER
    // Array.prototype.sort is stable, so newcomers keep their sorted order.
    return [...visible].sort((a, b) => position(a.id) - position(b.id))
  })

  const heldPage = ref<Set<string> | null>(null)
  const drawn = computed(() =>
    heldPage.value
      ? ordered.value.filter((row) => heldPage.value!.has(row.id))
      : ordered.value.slice((page.value - 1) * RENDER_LIMIT, page.value * RENDER_LIMIT),
  )

  watch([() => ordered.value.length, selectedId], ([length, selected]) => {
    if (!selected) page.value = Math.min(page.value, Math.max(1, Math.ceil(length / RENDER_LIMIT)))
  })
  watch(page, () => {
    selectedId.value = ''
    releaseOrder()
    tableRegion.value?.scrollTo({ top: 0 })
  })

  const holdOrder = () => {
    heldOrder.value = new Map(ordered.value.map((row, index) => [row.id, index]))
  }
  const releaseOrder = () => {
    heldOrder.value = null
    heldPage.value = null
  }

  const counts = computed<Record<ConnectionTab, number>>(() => ({
    active: active.value.length,
    closed: closed.value.length,
    all: active.value.length + closed.value.length,
  }))

  /** Every source seen this session, so a device can be named after it went quiet. */
  const knownSources = computed(() =>
    [...new Set([...active.value, ...closed.value].map((row) => row.source_ip))].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    ),
  )

  const onSort = (key: ColumnKey) => {
    releaseOrder()
    if (sortKey.value === key) {
      ascending.value = !ascending.value
      return
    }
    sortKey.value = key
    // Numbers are read largest-first ("what is using the bandwidth"), text A→Z.
    ascending.value = !NUMERIC_COLUMNS.has(key)
  }

  const onSelect = (id: string) => {
    if (selectedId.value === id) {
      selectedId.value = ''
      releaseOrder()
      return
    }
    heldPage.value = new Set(drawn.value.map((row) => row.id))
    // Capture the order as it is on screen NOW, before anything can move.
    if (!heldOrder.value) holdOrder()
    selectedId.value = id
  }

  // A new tab, search or device is a new list: holding the old order over it
  // would be sorting by positions that no longer mean anything.
  watch([tab, query, source], () => {
    page.value = 1
    selectedId.value = ''
    releaseOrder()
  })

  const closeOne = async (id: string) => {
    if (closing.value.has(id)) return
    delete closeErrors.value[id]
    closing.value = new Set([...closing.value, id])
    try {
      await closeConnection(id)
    } catch (err) {
      closeErrors.value[id] = apiErrorMessage(err, t('connections.closeFailed'))
    } finally {
      const next = new Set(closing.value)
      next.delete(id)
      closing.value = next
    }
  }

  const closeAll = async () => {
    const ok = await confirm({
      title: t('connections.closeAll'),
      message: t('connections.closeAllConfirm', { n: active.value.length }),
      confirmLabel: t('connections.closeAll'),
      tone: 'danger',
    })
    if (!ok) return
    closingAll.value = true
    try {
      await closeAllConnections()
    } catch (err) {
      notify.apiError(err, t('connections.closeFailed'))
    } finally {
      closingAll.value = false
    }
  }

  type TipTone = 'info' | 'warn' | 'error'

  /**
   * What the info icon says right now: the current state first, then the two
   * standing facts about this page. The standing ones are always present, so the
   * tooltip is never empty and the icon never has to appear or disappear.
   */
  const tips = computed<{ text: string; tone: TipTone }[]>(() => {
    const list: { text: string; tone: TipTone }[] = []
    if (!running.value) list.push({ text: t('connections.stopped'), tone: 'warn' })
    else if (error.value) list.push({ text: error.value, tone: 'error' })
    else if (connecting.value && !totals.value)
      list.push({ text: t('connections.connecting'), tone: 'info' })
    else if (paused.value) list.push({ text: t('connections.pausedNote'), tone: 'info' })
    list.push({ text: t('connections.tips.refresh'), tone: 'info' })
    list.push({ text: t('connections.closedNote', { max: CLOSED_LIMIT }), tone: 'info' })
    return list
  })

  /** The most serious tone present; it colours the icon. */
  const tipTone = computed<TipTone>(() =>
    tips.value.some((tip) => tip.tone === 'error')
      ? 'error'
      : tips.value.some((tip) => tip.tone === 'warn')
        ? 'warn'
        : 'info',
  )

  return {
    active,
    closed,
    now,
    connecting,
    error,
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
  }
}
