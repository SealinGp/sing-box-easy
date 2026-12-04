import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { subscriptionService } from '../client'
import type { Subscription } from '../model'
import { useNotify } from '../../../shared/ui/useNotify'
import { subscriptionHealth } from './subscriptionHealth'
import { summarizeUpdate, updateSubscriptionsSequentially } from './subscriptionUpdate'
import { safeExternalUrl } from '../../../shared/safeExternalUrl'
import { summarizePlan } from './subscriptionInfo'
import { subProbeService } from '../probeClient'
import type { ProbePoint } from '../../../shared/probe'

export function useSubscriptionsPage() {
  const { t } = useI18n()
  const notify = useNotify()

  const subscriptions = ref<Subscription[]>([])
  const isLoading = ref(false)
  const isUpdating = ref<string[]>([])

  const loadSubscriptions = async () => {
    try {
      isLoading.value = true
      const response = await subscriptionService.getSubscriptions()
      subscriptions.value = response.data.subscriptions || []
    } catch (error) {
      notify.apiError(error, t('subscriptions.notify.loadError'))
    } finally {
      isLoading.value = false
    }
  }

  /**
   * The provider's site, or null when this subscription has none (or has one
   * that is not safe to link). Drives whether the name renders as a link.
   */
  const officialLink = (subscription: Subscription) => safeExternalUrl(subscription.official_url)

  // Confirmation already happened in the row's <PopConfirm>, which names the
  // subscription being removed — the centre-screen modal it replaced could not,
  // so "Delete subscription?" gave no way to check WHICH row was clicked.
  const deleteSubscription = async (subscription: Subscription) => {
    try {
      const response = await subscriptionService.deleteSubscription(subscription.id)
      notify.success(response.data.message || t('subscriptions.notify.deletedOk'))
      await loadSubscriptions()
    } catch (error) {
      notify.apiError(error, t('subscriptions.notify.deleteError'))
    }
  }

  const updateSubscription = async (subscription: Subscription) => {
    if (isUpdating.value.includes(subscription.id)) return

    try {
      isUpdating.value.push(subscription.id)
      const response = await subscriptionService.updateSubscriptionContent(subscription.id)

      // The backend does not report success until sing-box has restarted with
      // the refreshed config, so the nodes shown here and the running service
      // cannot silently drift apart.
      // The same builder the Overview card uses, so one backend result cannot be
      // described two different ways depending on which screen you are on.
      const summary = summarizeUpdate(response.data, t)
      notify.success(t('subscriptions.notify.synced', { name: subscription.name, summary }))
      await loadSubscriptions()
      await subProbeService.runAfterRefresh(subscription, (error) => {
        notify.apiError(error, t('subProbe.notify.probeFailed'), t('subProbe.notify.probeFailed'))
      })
      // The refresh may have added or removed nodes, which changes the
      // denominator the column shows.
      await loadProbeStatus()
    } catch (error) {
      notify.apiError(error, t('subscriptions.notify.updateError'))
    } finally {
      const index = isUpdating.value.indexOf(subscription.id)
      if (index > -1) {
        isUpdating.value.splice(index, 1)
      }
    }
  }

  const updateAllSubscriptions = async () => {
    await updateSubscriptionsSequentially(subscriptions.value, updateSubscription)
  }

  const formatDate = (dateString?: string) => {
    if (!dateString) return t('common.never')
    return new Date(dateString).toLocaleString()
  }

  // The freshness rule itself lives in utils/subscriptionHealth so this page and
  // the Overview card cannot drift into disagreeing about the same subscription;
  // only the presentation is decided here.
  const getSubscriptionStatus = (subscription: Subscription) => {
    switch (subscriptionHealth(subscription)) {
      case 'never':
        return {
          type: 'warning' as const,
          text: t('subscriptions.status.notUpdated'),
        }
      case 'outdated':
        return {
          type: 'warning' as const,
          text: t('subscriptions.status.outdated'),
        }
      default:
        return {
          type: 'success' as const,
          text: t('subscriptions.status.updated'),
        }
    }
  }

  /**
   * Newest quality sample per subscription, keyed by id.
   *
   * One call for every row rather than one per row: the summary is a column, and
   * N round trips to draw a column is N-1 too many.
   */
  const probeLatest = ref<Record<string, ProbePoint>>({})

  const loadProbeStatus = async () => {
    try {
      const { data } = await subProbeService.getStatus()
      probeLatest.value = data.latest ?? {}
    } catch {
      // Quality is supplementary to this page: a subscription list that fails to
      // render because the prober is unreachable would be a worse page than one
      // with an empty column. The dialog reports the error when it is opened.
      probeLatest.value = {}
    }
  }

  // Lifecycle
  onMounted(() => {
    loadSubscriptions()
    loadProbeStatus()
  })
  return {
    summarizePlan,
    subscriptions,
    isLoading,
    isUpdating,
    loadSubscriptions,
    officialLink,
    deleteSubscription,
    updateSubscription,
    updateAllSubscriptions,
    formatDate,
    getSubscriptionStatus,
    probeLatest,
    loadProbeStatus,
  }
}
