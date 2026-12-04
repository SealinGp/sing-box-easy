import { computed, provide } from 'vue'
import { useServiceStore } from '../features/service/store'
import { proxyContextKey } from '../features/proxies/context'
import { useNodeQualityStore } from '../features/node-quality/store'
import NodeOrigin from '../features/subscriptions/NodeOrigin.vue'
import SubscriptionSource from '../features/subscriptions/SubscriptionSource.vue'
import ProxyNodeHistory from './ProxyNodeHistory.vue'

export function provideProxies() {
  const service = useServiceStore()
  const quality = useNodeQualityStore()
  provide(proxyContextKey, {
    running: computed(() => service.status?.status === 'running'),
    loadQuality(onlyIfNeeded = false) {
      if (!onlyIfNeeded || !quality.ready) void quality.load()
    },
    nodeOrigin: NodeOrigin,
    subscriptionSource: SubscriptionSource,
    nodeHistory: ProxyNodeHistory,
  })
}
