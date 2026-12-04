import { computed, ref, watch } from 'vue'
import { subscriptionService } from './client'
import { subProbeService } from './probeClient'
import type { Subscription } from './model'
import type { ProbePoint } from '../../shared/probe'
import { nodeSubscriptionId } from './nodeSubscription'

export function useNodeSubscriptionSummary(getName: () => string) {
  let generation = 0
  // The subscription owning this node, and its aggregate quality.
  const subscriptionId = computed(() => nodeSubscriptionId(getName()))
  const subscription = ref<Subscription | null>(null)
  const subscriptionName = computed(() => subscription.value?.name ?? '')
  const subscriptionPoint = ref<ProbePoint>()
  const subscriptionQualityOpen = ref(false)
  const subscriptionLoading = ref(false)
  const subscriptionError = ref(false)

  async function loadSubscription(current = generation) {
    const id = subscriptionId.value
    if (!id || subscriptionName.value) return

    subscriptionLoading.value = true
    subscriptionError.value = false
    try {
      const { data } = await subscriptionService.getSubscriptionByID(id)
      if (current === generation) subscription.value = data
    } catch {
      if (current === generation) subscriptionError.value = true
    } finally {
      if (current === generation) subscriptionLoading.value = false
    }
  }

  async function loadSubscriptionQuality(current = generation) {
    const id = subscriptionId.value
    if (!id) return

    try {
      const { data } = await subProbeService.getStatus()
      if (current === generation) subscriptionPoint.value = data.latest?.[id]
    } catch {
      // Missing quality data stays unknown; the shared cell can still open history.
      if (current === generation) subscriptionPoint.value = undefined
    }
  }

  function refresh() {
    const current = ++generation
    void loadSubscription(current)
    void loadSubscriptionQuality(current)
  }

  function close() {
    generation++
    subscriptionLoading.value = false
  }

  watch(
    getName,
    () => {
      close()
      subscription.value = null
      subscriptionPoint.value = undefined
      subscriptionQualityOpen.value = false
      subscriptionError.value = false
    },
    { flush: 'sync' },
  )

  return {
    subscriptionId,
    subscription,
    subscriptionName,
    subscriptionPoint,
    subscriptionQualityOpen,
    subscriptionLoading,
    subscriptionError,
    loadSubscription,
    loadSubscriptionQuality,
    refresh,
    close,
  }
}
