<script setup lang="ts">
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import SubscriptionProgress from './internal/SubscriptionProgress.vue'
import { reactive, ref } from 'vue'
import SubscriptionOrphans from './internal/SubscriptionOrphans.vue'
import SubscriptionCollection from './internal/SubscriptionCollection.vue'
import Button from '../../shared/ui/Button.vue'
import SubscriptionInfoKeywords from './internal/SubscriptionInfoKeywords.vue'
import { PlusIcon, ArrowPathIcon, CloudArrowDownIcon, TagIcon } from '@heroicons/vue/24/outline'
import { useSubscriptionsPage } from './internal/useSubscriptionsPage'
import SubscriptionEditor from './internal/SubscriptionEditor.vue'
import { useSubscriptionEditor } from './internal/useSubscriptionEditor'

defineProps<{ canManageOrphans: () => Promise<boolean>; restartCore: () => Promise<unknown> }>()
const showInfoKeywords = ref(false)
const page = useSubscriptionsPage()
const collection = reactive(page)
const { subscriptions, isLoading, isUpdating, loadSubscriptions, updateAllSubscriptions } = page
const editor = useSubscriptionEditor(loadSubscriptions)
</script>
<template>
  <div>
    <!-- Header: subtitle + actions -->
    <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <p class="text-gray-500 dark:text-gray-400">
        {{ $t('subscriptions.subtitle') }}
        <FieldHelp
          :label="$t('subscriptions.updateAll')"
          :text="$t('managed.jobs.help')"
        />
      </p>
      <!--
        These two read as the same button until you know the app: both were
        `variant="secondary"` with an `ArrowPathIcon` and near-synonymous
        labels, but they do very different things.

          Reload list  — re-reads what this panel already has. Local, read-only,
                         instant. Circular arrow = "refresh the view", and it is
                         the quietest control here.
          Update all   — walks every subscription, fetches the provider's feed
                         and re-imports nodes. Network, mutating, slow. It shares
                         `CloudArrowDownIcon` with the per-row update button,
                         because it is that same operation applied to every row.
      -->
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          :loading="isLoading && !isUpdating.length"
          @click="loadSubscriptions"
          :disabled="isLoading"
          :title="$t('subscriptions.tooltip.refreshList')"
        >
          <ArrowPathIcon class="h-4 w-4" />
          {{ $t('subscriptions.refresh') }}
        </Button>
        <Button
          v-if="subscriptions.length > 0"
          variant="secondary"
          :loading="isUpdating.length === subscriptions.length"
          @click="updateAllSubscriptions"
          :disabled="isUpdating.length > 0"
          :title="$t('subscriptions.tooltip.updateAll')"
        >
          <CloudArrowDownIcon class="h-4 w-4" />
          {{ $t('subscriptions.updateAll') }}
        </Button>
        <Button
          variant="secondary"
          @click="showInfoKeywords = true"
          :title="$t('subscriptions.keywords.tooltip')"
        >
          <TagIcon class="h-4 w-4" />
          {{ $t('subscriptions.keywords.button') }}
        </Button>
        <Button @click="editor.open()">
          <PlusIcon class="h-4 w-4" />
          {{ $t('subscriptions.add') }}
        </Button>
      </div>
    </div>

    <SubscriptionProgress :subscriptions="subscriptions" />
    <SubscriptionOrphans
      :can-manage-orphans="canManageOrphans"
      :restart-core="restartCore"
      :refresh-key="
        subscriptions.map((s) => s.id + s.last_update).join('|') + isLoading + isUpdating.join('|')
      "
      @cleaned="loadSubscriptions"
    />
    <SubscriptionCollection
      :page="collection"
      @add="editor.open()"
      @edit="editor.open"
    />

    <!-- Info-label keywords editor -->
    <SubscriptionInfoKeywords v-model="showInfoKeywords" />

    <SubscriptionEditor
      :subscriptions="subscriptions"
      :editor="editor"
    />
  </div>
</template>
