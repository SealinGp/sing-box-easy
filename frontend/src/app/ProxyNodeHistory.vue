<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import NodeHistory from '../features/node-quality/NodeHistory.vue'
import SubscriptionQualityCell from '../features/subscriptions/SubscriptionQualityCell.vue'
import { nodeNameWithoutSubscription } from '../features/subscriptions/nodeSubscription'
import { useNodeSubscriptionSummary } from '../features/subscriptions/useNodeSubscriptionSummary'
import type { NodeDelaySample } from '../shared/nodeDelay'
import { FOCUS_PAGES, focusLink } from '../shared/focusTarget'

const props = defineProps<{ name: string; history?: NodeDelaySample[] }>()
const { t } = useI18n()
const {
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
} = useNodeSubscriptionSummary(() => props.name)
</script>

<template>
  <NodeHistory
    :name="name"
    :heading="nodeNameWithoutSubscription(name)"
    :history="history"
    :detail-open="subscriptionQualityOpen"
    @refresh="refresh"
    @closed="close"
  >
    <template #origin="{ dismiss }">
      <div
        v-if="subscriptionId"
        class="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs"
        :aria-busy="subscriptionLoading"
      >
        <span class="text-text-secondary">{{ t('proxies.quality.subscription') }}</span>
        <RouterLink
          :to="focusLink(FOCUS_PAGES.subscriptions, subscriptionId)"
          class="break-all rounded-control text-primary-600 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary-500 dark:text-primary-400"
          @click="dismiss"
        >
          {{ subscriptionName || subscriptionId }}
        </RouterLink>
        <SubscriptionQualityCell
          v-if="subscription"
          :subscription="subscription"
          :point="subscriptionPoint"
          size="small"
          @update:detail-visible="subscriptionQualityOpen = $event"
          @refresh="loadSubscriptionQuality()"
        />
        <span
          v-if="subscriptionError"
          class="text-text-secondary"
        >
          {{ t('proxies.quality.subscriptionLoadFailed') }}
          <button
            type="button"
            class="rounded-control underline focus-visible:outline-2 focus-visible:outline-primary-500"
            @click="loadSubscription()"
          >
            {{ t('proxies.retry') }}
          </button>
        </span>
      </div>
    </template>
  </NodeHistory>
</template>
