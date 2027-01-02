<script setup lang="ts">
import { usePhoneLayout } from '../../../shared/ui/usePhoneLayout'
import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
import SubscriptionNameLink from './SubscriptionNameLink.vue'
import CardActions from '../../../shared/ui/CardActions.vue'
import TruncatedText from '../../../shared/ui/TruncatedText.vue'
import SubscriptionActions from './SubscriptionActions.vue'
import type { Subscription } from '../model'
import { computed, type UnwrapRef } from 'vue'
import { FOCUS_PAGES } from '../../../shared/focusTarget'
import { useFocusTarget } from '../../../shared/ui/useFocusTarget'
import { useI18n } from 'vue-i18n'
import type { useSubscriptionsPage } from './useSubscriptionsPage'
import Button from '../../../shared/ui/Button.vue'
import StatusIndicator from '../../../shared/ui/StatusIndicator.vue'
import Table from '../../../shared/ui/Table.vue'
import CopyIcon from '../../../shared/ui/CopyIcon.vue'
import SubscriptionQualityCell from '../SubscriptionQualityCell.vue'
import SubscriptionQuotaDetails from './SubscriptionQuotaDetails.vue'
import { ClockIcon } from '@heroicons/vue/24/outline'
const { page } = defineProps<{ page: UnwrapRef<ReturnType<typeof useSubscriptionsPage>> }>()
const emit = defineEmits<{ add: []; edit: [subscription: Subscription] }>()
const { t } = useI18n()
const { summarizePlan, officialLink, formatDate, getSubscriptionStatus } = page
const subscriptions = computed(() => page.subscriptions)
const { isFocused } = useFocusTarget(() => subscriptions.value.length > 0)
const isUpdating = computed(() => page.isUpdating)
const probeLatest = computed(() => page.probeLatest)
const { loadProbeStatus, deleteSubscription, updateSubscription } = page
const columns = computed(() => [
  { key: 'name', label: t('subscriptions.table.subscription'), class: 'w-56' },
  { key: 'status', label: t('subscriptions.table.status'), class: 'w-36' },
  { key: 'quality', label: t('subProbe.column'), class: 'w-64' },
  { key: 'quota', label: t('subscriptions.table.info'), class: 'w-56' },
  { key: 'expiry', label: t('overview.subscriptions.expires'), class: 'w-36' },
  { key: 'updated', label: t('subscriptions.table.lastUpdate'), class: 'w-44' },
  { key: 'actions', minWidth: 144, label: t('subscriptions.table.actions'), class: 'w-36' },
])
const phone = usePhoneLayout()
</script>
<template>
  <div>
    <Table
      :force-cards="phone"
      :scroll="!phone"
      class="subscription-list [&_td]:align-middle [&_td]:overflow-hidden table-surface"
      table-class="table-fixed"
      :columns="columns"
      column-storage-key="subscriptions"
      :loading="page.isLoading && !subscriptions.length"
      :empty="!subscriptions.length"
    >
      <template #empty>
        <p>{{ t('subscriptions.empty.title') }}</p>
        <Button
          class="mt-3"
          @click="emit('add')"
        >
          {{ t('subscriptions.add') }}
        </Button>
      </template>
      <tr
        v-for="subscription in subscriptions"
        :key="subscription.id"
        :class="{ 'focus-target': isFocused(subscription.id) }"
      >
        <td data-cell-tooltip="false">
          <SubscriptionNameLink
            :name="subscription.name"
            :href="officialLink(subscription)"
          />
          <RouterLink
            class="inline-flex min-h-8 items-center text-xs text-primary hover:underline focus-visible:outline-2"
            :to="{ path: FOCUS_PAGES.outbounds, query: { subscription: subscription.id } }"
          >
            {{ $t('nav.viewOutbounds') }} →
          </RouterLink>
        </td>
        <td>
          <StatusIndicator
            :variant="getSubscriptionStatus(subscription).type"
            :busy="isUpdating.includes(subscription.id)"
          >
            <TruncatedText :text="getSubscriptionStatus(subscription).text" />
          </StatusIndicator>
        </td>
        <td data-cell-tooltip="false">
          <SubscriptionQualityCell
            size="list"
            :point="probeLatest[subscription.id]"
            :subscription="subscription"
            @refresh="loadProbeStatus"
          />
        </td>
        <td data-cell-tooltip="false">
          <SubscriptionQuotaDetails
            compact
            :show-expiry="false"
            :plan="summarizePlan(subscription)"
            :subscription-name="subscription.name"
          />
        </td>
        <td><TruncatedText :text="summarizePlan(subscription).expiresLabel ?? '—'" /></td>
        <td><TruncatedText :text="formatDate(subscription.last_update)" /></td>
        <td
          class="col-actions"
          data-cell-tooltip="false"
        >
          <SubscriptionActions
            :subscription="subscription"
            :busy="isUpdating.includes(subscription.id)"
            @update="updateSubscription(subscription)"
            @edit="emit('edit', subscription)"
            @delete="deleteSubscription(subscription)"
          />
        </td>
      </tr>
      <template #cards="{ selected, toggle }">
        <div
          class="subscription-cards grid grid-cols-[repeat(auto-fill,minmax(min(100%,var(--collection-card-width,560px)),1fr))] gap-4 items-start"
        >
          <article
            class="subscription-card relative flex min-w-0 flex-col gap-[18px] rounded-2xl border border-border bg-bg-secondary p-6"
            v-for="subscription in subscriptions"
            :key="subscription.id"
            :class="{ 'focus-target': isFocused(subscription.id) }"
            :data-collection-selected="selected.has(subscription.id)"
          >
            <input
              type="checkbox"
              class="collection-checkbox"
              :aria-label="t('common.collection.select')"
              :checked="selected.has(subscription.id)"
              @change="toggle(subscription.id)"
            />
            <section>
              <div class="flex min-w-0 flex-col gap-1 max-w-full">
                <SubscriptionNameLink
                  :name="subscription.name"
                  :href="officialLink(subscription)"
                />
                <div class="flex flex-wrap items-center justify-between gap-x-2">
                  <RouterLink
                    class="inline-flex min-h-8 max-md:min-h-11 items-center text-xs text-primary hover:underline focus-visible:outline-2"
                    :to="{ path: FOCUS_PAGES.outbounds, query: { subscription: subscription.id } }"
                  >
                    {{ $t('nav.viewOutbounds') }} →
                  </RouterLink>
                  <div class="flex items-center gap-1 min-w-0">
                    <span class="text-xs text-gray-400 dark:text-gray-500 shrink-0">
                      {{ $t('subscriptions.table.id') }}
                    </span>
                    <TooltipTarget
                      as="span"
                      class="font-mono text-xs text-gray-500 dark:text-gray-400 truncate"
                      :text="subscription.id"
                    >
                      {{ subscription.id }}
                    </TooltipTarget>
                    <CopyIcon
                      :text="subscription.id"
                      size="xs"
                      :label="$t('subscriptions.tooltip.copyId')"
                    />
                  </div>
                </div>
                <div class="flex items-center gap-1 min-w-0">
                  <TooltipTarget
                    as="span"
                    class="text-xs text-gray-500 dark:text-gray-400 truncate"
                    :text="subscription.url"
                  >
                    {{ subscription.url }}
                  </TooltipTarget>
                  <CopyIcon
                    :text="subscription.url"
                    :label="$t('subscriptions.tooltip.copy')"
                  />
                </div>
              </div>
            </section>
            <section>
              <div class="flex flex-col items-start gap-1.5">
                <StatusIndicator
                  :variant="getSubscriptionStatus(subscription).type"
                  :busy="isUpdating.includes(subscription.id)"
                >
                  {{ getSubscriptionStatus(subscription).text }}
                </StatusIndicator>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs text-text-secondary">
                    {{ $t('subscriptions.form.autoUpdate') }}:
                  </span>
                  <StatusIndicator :variant="subscription.auto_update ? 'success' : 'secondary'">
                    {{
                      subscription.auto_update
                        ? $t('subscriptions.enabled')
                        : $t('subscriptions.disabled')
                    }}
                  </StatusIndicator>
                  <TooltipTarget
                    as="span"
                    v-if="subscription.auto_update && subscription.update_interval"
                    class="inline-flex items-center gap-1 text-xs text-text-secondary"
                    :text="$t('subscriptions.form.updateInterval')"
                  >
                    <ClockIcon class="h-3 w-3" />
                    {{ subscription.update_interval }}
                  </TooltipTarget>
                </div>
                <TooltipTarget
                  as="span"
                  class="text-xs text-gray-400 dark:text-gray-500 whitespace-nowrap"
                  :text="$t('subscriptions.table.lastUpdate')"
                >
                  {{ $t('subscriptions.table.lastUpdate') }}:
                  {{ formatDate(subscription.last_update) }}
                </TooltipTarget>
              </div>
            </section>
            <section>
              <SubscriptionQualityCell
                :point="probeLatest[subscription.id]"
                :subscription="subscription"
                @refresh="loadProbeStatus"
              />
            </section>
            <section>
              <SubscriptionQuotaDetails
                :plan="summarizePlan(subscription)"
                :subscription-name="subscription.name"
              />
            </section>
            <CardActions>
              <SubscriptionActions
                expanded
                :subscription="subscription"
                :busy="isUpdating.includes(subscription.id)"
                @update="updateSubscription(subscription)"
                @edit="emit('edit', subscription)"
                @delete="deleteSubscription(subscription)"
              />
            </CardActions>
          </article>
        </div>
      </template>
    </Table>
  </div>
</template>
