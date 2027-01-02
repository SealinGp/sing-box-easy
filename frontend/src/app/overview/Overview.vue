<script setup lang="ts">
import { ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { coreProfile } from '../../shared/config/coreProfile'
import { provideConnections } from '../connections'
import '../../style/masonry.css'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave } from 'vue-router'
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import { useServiceStore } from '../../features/service/store'
import MobileProxySummary from '../../features/proxies/MobileProxySummary.vue'
import OverviewLayoutEditor from './OverviewLayoutEditor.vue'
import Button from '../../shared/ui/Button.vue'
import Skeleton from '../../shared/ui/Skeleton.vue'
import { useOverviewLayout } from './useOverviewLayout'
import ServiceStatusCard from '../../features/service/ServiceStatusCard.vue'
import ConnectionsOverviewCard from '../../features/connections/ConnectionsOverviewCard.vue'
import SubscriptionsOverviewCard from '../../features/subscriptions/SubscriptionsOverviewCard.vue'
import DnsProbeCard from '../../features/diagnostics/DnsProbeCard.vue'
import RouteProbeCard from '../../features/diagnostics/RouteProbeCard.vue'
import ApiEndpointsCard from '../../features/experimental/ApiEndpointsCard.vue'
import OverviewTrafficFlow from './OverviewTrafficFlow.vue'
import LatencyOverviewCard from '../../features/diagnostics/LatencyOverviewCard.vue'
import NetworkInfoOverviewCard from '../../features/diagnostics/NetworkInfoOverviewCard.vue'

const cards = [
  { id: 'route-topology', component: OverviewTrafficFlow, title: 'routeFlow.title' },
  { id: 'service-status', component: ServiceStatusCard, title: 'overview.serviceStatus' },
  { id: 'connections', component: ConnectionsOverviewCard, title: 'overview.connections.title' },
  { id: 'latency', component: LatencyOverviewCard, title: 'overview.networkChecks.latency' },
  {
    id: 'network-info',
    component: NetworkInfoOverviewCard,
    title: 'overview.networkChecks.networkInfo',
  },
  {
    id: 'subscriptions',
    component: SubscriptionsOverviewCard,
    title: 'overview.subscriptions.title',
  },
  { id: 'dns-probe', component: DnsProbeCard, title: 'dnsProbe.title' },
  { id: 'route-probe', component: RouteProbeCard, title: 'routeProbe.title' },
  { id: 'api-endpoints', component: ApiEndpointsCard, title: 'overview.apis.title' },
]
/** The one card that takes a whole row: the flow diagram needs the width. */
const WIDE_CARD = 'route-topology'
const defaults = cards.map((card) => card.id)
import Relationship from '../../features/instance/Relationship.vue'
import { provide, shallowRef } from 'vue'
import { livePaths } from './livePaths'
import type { Sample } from '../../features/instance/paths'
const samples = shallowRef<Sample[]>([])
provide(livePaths, samples)
provideConnections()
const { t } = useI18n()
const phone = usePhoneLayout()
const service = useServiceStore()
const reorder = useOverviewLayout(defaults)
const { order, hidden, enabled, saving, loading, error, message, dirty, authEnabled, reset, load } =
  reorder
const editorCards = computed(() => order.value.map((id) => cards.find((card) => card.id === id)!))
const renderedCards = computed(() =>
  order.value
    .filter((id) => !hidden.value.includes(id))
    .map((id) => cards.find((card) => card.id === id)!),
)

// Leaving the overview discards its unsaved arrangement; saved layouts reload
// from the current account when this route is visited again.
onBeforeRouteLeave(() => {
  if (enabled.value) reorder.cancel()
})
onMounted(load)
</script>

<template>
  <div class="page-shell masonry-container">
    <Relationship
      v-if="!enabled"
      :samples="samples"
      :running="service.status ? service.status.status !== 'stopped' : undefined"
    />
    <div
      v-if="!enabled"
      class="mb-4 flex flex-wrap items-center justify-between gap-2"
    >
      <RouterLink
        to="/dashboard/config/compatibility"
        class="flex flex-wrap items-center gap-2 py-1 text-sm font-medium text-primary hover:underline"
      >
        <ShieldCheckIcon
          class="size-5"
          aria-hidden="true"
        />
        {{ t('compatibility.title') }}
        <span
          v-if="coreProfile.failed.value"
          class="text-text-secondary"
        >
          · {{ t('compatibility.unknown') }}
        </span>
        <span
          v-else-if="coreProfile.info.value?.compatibility?.revision"
          class="text-text-secondary"
        >
          · {{ t('compatibility.summary', { count: coreProfile.findings.value.length }) }}
          <template v-if="coreProfile.findings.value[0]">
            · {{ t('compatibility.rule.' + coreProfile.findings.value[0].id + '.title') }}
          </template>
        </span>
      </RouterLink>
      <Button
        variant="secondary"
        size="sm"
        :disabled="loading || saving"
        :loading="saving"
        @click="reorder.start"
      >
        {{ t('overview.layout.customize') }}
      </Button>
    </div>
    <div
      v-if="enabled"
      class="overview-toolbar [&.is-arranging]:sticky [&.is-arranging]:top-2 [&.is-arranging]:z-10 [&.is-arranging]:p-3 [&.is-arranging]:border [&.is-arranging]:border-[var(--glass-border-muted)] [&.is-arranging]:rounded-surface [&.is-arranging]:bg-[var(--glass-bg-strong)] [&.is-arranging]:shadow-surface is-arranging mb-4 flex flex-wrap items-center gap-2"
      aria-live="polite"
    >
      <div class="mr-auto min-w-0">
        <p class="text-sm font-semibold text-gray-900 dark:text-white">
          {{ t('overview.layout.arranging') }}
        </p>
        <p class="hidden text-xs text-gray-500 dark:text-gray-400 sm:block">
          {{ t('overview.layout.hint') }}
        </p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        action
        :disabled="saving"
        @click="reset"
      >
        {{ t('overview.layout.reset') }}
      </Button>
      <Button
        variant="secondary"
        size="sm"
        action
        :disabled="saving"
        @click="reorder.cancel"
      >
        {{ t('common.cancel') }}
      </Button>
      <Button
        size="sm"
        action
        :loading="saving"
        @click="reorder.save"
      >
        {{ dirty ? t('common.save') : t('overview.layout.done') }}
      </Button>
    </div>
    <p
      v-if="enabled && !authEnabled"
      class="mb-4 text-sm text-gray-500"
    >
      {{ t('overview.layout.local') }}
    </p>
    <p
      v-if="error"
      role="alert"
      class="mb-4 text-sm text-red-600"
    >
      {{ error }}
    </p>
    <p
      v-if="message"
      role="status"
      class="mb-4 text-sm text-text-secondary"
    >
      {{ message }}
    </p>
    <p
      v-if="!enabled && !loading && !renderedCards.length"
      class="mb-4 rounded-surface border border-dashed border-border p-6 text-sm text-text-secondary"
    >
      {{ t('overview.layout.empty') }}
    </p>
    <OverviewLayoutEditor
      v-if="enabled"
      :inert="saving"
      :cards="editorCards"
      :hidden="hidden"
      :columns="1"
      @hide="reorder.hide"
      @add="reorder.add"
      @move="(from, to) => reorder.nudge(from, to - from)"
    />
    <div
      v-if="loading"
      class="overview-grid isolate [--overview-card-max:26rem] masonry-layout"
      role="status"
      :aria-label="t('common.loading')"
    >
      <Skeleton
        v-for="index in 3"
        :key="index"
        class="h-48 w-full"
      />
    </div>
    <TransitionGroup
      v-show="!enabled"
      move-class="transition-transform duration-[var(--motion-panel)] ease-[var(--motion-continuous)] motion-reduce:transition-none"
      tag="div"
      class="overview-grid isolate [--overview-card-max:26rem] masonry-layout"
      :class="{ 'mobile-overview-default': order.join() === defaults.join() }"
      :aria-busy="loading || saving"
    >
      <div
        v-for="card in loading ? [] : renderedCards"
        :key="card.id"
        class="overview-tile min-w-0 [&.is-wide]:[column-span:all] [&.is-wide]:[--overview-card-max:32rem]"
        :class="{ 'is-wide': card.id === WIDE_CARD }"
      >
        <div
          :data-tile="card.id"
          class="overview-tile-surface relative min-w-0 rounded-surface transition-[transform,opacity,box-shadow] duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] motion-reduce:transition-none"
        >
          <component
            :is="card.component"
            class="overview-card min-h-0 max-h-[var(--overview-card-max)] overflow-auto [&.overview-card-frame]:overflow-hidden quiet-scrollbar"
          />
        </div>
      </div>
      <MobileProxySummary
        v-if="phone && !loading"
        key="proxy-summary"
        class="mobile-proxy-summary"
        :running="service.status?.status === 'running'"
      />
    </TransitionGroup>
  </div>
</template>
