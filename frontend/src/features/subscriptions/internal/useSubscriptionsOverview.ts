import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { overviewQuality } from './overviewQuality'
import { formatAvailability } from '../../../shared/ui/probe/probeChart'
import { useI18n } from 'vue-i18n'
import { subProbeService } from '../probeClient'
import { subscriptionService } from '../client'
import { useNotify } from '../../../shared/ui/useNotify'
import { summarizePlan, type PlanSummary } from './subscriptionInfo'
import { safeExternalUrl } from '../../../shared/safeExternalUrl'
import { useSubscriptionJobs } from '../subscriptionJobs'
import { subscriptionHealth, type SubscriptionHealth } from './subscriptionHealth'
import { formatRelativeTime } from '../../../shared/relativeTime'
import type { Subscription } from '../model'
import type { ProbePoint } from '../../../shared/probe'

export function useSubscriptionsOverview() {
  const { t, locale } = useI18n()
  const notify = useNotify()

  const subscriptions = ref<Subscription[]>([])
  /** First paint only. A manual refresh deliberately does NOT set this. */
  const loading = ref(true)
  /** A re-read is in flight — keeps the rows on screen rather than blanking. */
  const refreshing = ref(false)
  /** Set when the fetch failed, so the card can say so instead of showing "0". */
  const failed = ref(false)
  /** Whether any fetch has ever succeeded. Guards the failure fallback below. */
  const loaded = ref(false)

  const SUBSCRIPTIONS_ROUTE = '/dashboard/outbounds/subscriptions'

  /**
   * @param manual `true` when the read is part of an operator-triggered action.
   *
   * The two modes differ in what they do to the card while the request is in
   * flight. The initial load has nothing to show, so it takes over the card with
   * a spinner. A manual re-read already has rows on screen — blanking them would
   * make the card flash and lose the numbers the operator is reading, so it
   * leaves them up.
   */
  async function load(manual = false) {
    if (manual) refreshing.value = true
    else loading.value = true

    try {
      const response = await subscriptionService.getSubscriptions()
      subscriptions.value = response.data.subscriptions || []
      loaded.value = true
      // Clear a stale failure so a recovered fetch stops showing the error.
      failed.value = false
    } catch (err) {
      // A failed refresh must not discard rows that are already on screen: stale
      // quota figures beat an error message that replaces them. Only a load that
      // has never succeeded falls back to the error state. `loaded` is tracked
      // rather than testing `subscriptions.length`, which cannot tell "fetch
      // failed" apart from "fetched fine, you have none".
      if (!loaded.value) failed.value = true
      notify.apiError(err, t('overview.subscriptions.loadFailed'))
    } finally {
      loading.value = false
      refreshing.value = false
    }
  }

  /**
   * Newest quality sample per subscription.
   *
   * Read alongside the list, not instead of it: quality is one line on a card
   * whose subject is quota and expiry, so a prober that is off or unreachable
   * must cost this card nothing — the line simply does not render.
   */
  const probeLatest = ref<Record<string, ProbePoint>>({})

  async function loadProbe() {
    try {
      const { data } = await subProbeService.getStatus()
      probeLatest.value = data.latest ?? {}
    } catch {
      // Deliberately silent. The Subscriptions page reports probe failures; a
      // toast here would fire on every dashboard visit of a deployment that has
      // no clash_api configured, which is a supported way to run the panel.
      probeLatest.value = {}
    }
  }

  let timer: ReturnType<typeof setInterval> | undefined
  onBeforeUnmount(() => clearInterval(timer))
  onMounted(() => {
    timer = setInterval(() => {
      if (!document.hidden) void loadProbe()
    }, 60000)
    void load()
    void loadProbe()
  })

  type RowState = 'updating' | 'ok' | 'error'
  interface RowStatus {
    state: RowState
    message: string
  }
  const {
    busy: updating,
    statuses: rowStatus,
    run,
  } = useSubscriptionJobs(() => Promise.all([load(true), loadProbe()]))
  function updateOne(id: string) {
    const subscription = subscriptions.value.find((s) => s.id === id)
    if (subscription) return run([subscription])
  }
  function updateAll() {
    return run(subscriptions.value)
  }

  interface SubscriptionRow {
    subscription: Subscription
    id: string
    name: string
    /** The provider's site, already vetted as a linkable http(s) URL. */
    officialUrl: string | null
    health: SubscriptionHealth
    /** What the health dot means, and why it is that colour. */
    healthDetail: string
    plan: PlanSummary
    /** Transient outcome of the last update, or null when there is none. */
    status: RowStatus | null
    /** Newest quality sample, or null when this subscription has none. */
    probe: ProbePoint | null
  }

  const rows = computed<SubscriptionRow[]>(() =>
    subscriptions.value.map((subscription) => {
      const plan = summarizePlan(subscription)
      return {
        subscription,
        id: subscription.id,
        name: subscription.name,
        officialUrl: safeExternalUrl(subscription.official_url),
        health: subscriptionHealth(subscription),
        healthDetail: healthDetail(subscription),
        plan,
        status: rowStatus.value[subscription.id] ?? null,
        probe:
          subscription.probe_enabled === false
            ? null
            : (probeLatest.value[subscription.id] ?? null),
      }
    }),
  )

  const summary = computed(() => {
    const quality = overviewQuality(rows.value)
    if (!quality) return ''
    return t('overview.subscriptions.reachability', {
      ...quality,
      count: rows.value.length,
      percent: formatAvailability(quality),
    })
  })
  function sampleTime(at: string) {
    const date = new Date(at)
    return Number.isFinite(date.getTime()) ? date.toLocaleString(locale.value) : ''
  }

  const healthDotClass = (health: SubscriptionHealth) => {
    switch (health) {
      case 'ok':
        return 'bg-green-500'
      case 'outdated':
        return 'bg-amber-500'
      default:
        return 'bg-gray-400'
    }
  }

  const healthLabel = (health: SubscriptionHealth) => {
    switch (health) {
      case 'ok':
        return t('subscriptions.status.updated')
      case 'outdated':
        return t('subscriptions.status.outdated')
      default:
        return t('subscriptions.status.notUpdated')
    }
  }

  /**
   * Why the dot is the colour it is, in the operator's own terms.
   *
   * The state name alone ("outdated") does not answer the question that makes
   * someone hover an amber dot, which is "what happened to this subscription?".
   * The facts that produced the colour do: when it was last fetched, and the
   * cadence it is being judged against (subscriptionHealth mirrors the backend's
   * own refresh rule).
   */
  const healthDetail = (subscription: Subscription): string => {
    const health = subscriptionHealth(subscription)
    if (health === 'never') return t('overview.subscriptions.healthNeverDetail')

    const lastUpdate = new Date(subscription.last_update ?? '').getTime()
    // Unparseable timestamps are already treated as "not evidence of staleness"
    // by subscriptionHealth; say nothing rather than render "Invalid Date".
    const when = Number.isNaN(lastUpdate)
      ? ''
      : formatRelativeTime(lastUpdate, locale.value, Date.now())
    if (!when) return ''

    if (health === 'outdated') {
      return t('overview.subscriptions.healthOutdatedDetail', {
        when,
        interval: subscription.update_interval,
      })
    }
    return t('overview.subscriptions.healthOkDetail', { when })
  }

  /**
   * "in 12 days" / "expires today" / "expired". Falls back to the raw provider
   * string when the date could not be interpreted.
   */
  const expiryLabel = (plan: PlanSummary) => {
    const days = plan.daysUntilExpiry
    if (days === null) return plan.expiresLabel ?? ''
    if (days < 0) return t('overview.subscriptions.expired')
    if (days === 0) return t('overview.subscriptions.expiresToday')
    return t('overview.subscriptions.expiresInDays', { days }, days)
  }

  const expiryIsUrgent = (plan: PlanSummary) =>
    plan.daysUntilExpiry !== null && plan.daysUntilExpiry <= 7

  const expiryTitle = (plan: PlanSummary) =>
    plan.expiresLabel ? `${t('overview.subscriptions.expires')}: ${plan.expiresLabel}` : ''

  /**
   * Colour for a row's status line. Neutral while in flight — an update that has
   * not finished has no outcome yet, and colouring it green or red before the
   * provider answers would be a claim the card cannot back.
   */
  const statusToneClass = (state: RowState) => {
    switch (state) {
      case 'ok':
        return 'text-green-600 dark:text-green-400'
      case 'error':
        return 'text-red-600 dark:text-red-400'
      default:
        return 'text-gray-500 dark:text-gray-400'
    }
  }

  // Formats the count in the viewer's locale (e.g. Arabic-Indic digits).
  const formatCount = (value: number) => value.toLocaleString(locale.value)
  return {
    subscriptions,
    loading,
    refreshing,
    updating,
    failed,
    loaded,
    rows,
    summary,
    sampleTime,
    SUBSCRIPTIONS_ROUTE,
    loadProbe,
    updateOne,
    updateAll,
    healthDotClass,
    healthLabel,
    expiryLabel,
    expiryIsUrgent,
    expiryTitle,
    statusToneClass,
    formatCount,
  }
}
