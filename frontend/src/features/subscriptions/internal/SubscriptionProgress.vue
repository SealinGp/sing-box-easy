<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '../../../shared/ui/Button.vue'
import { useSubscriptionJobs } from '../subscriptionJobs'
import type { Subscription } from '../model'
defineProps<{ subscriptions: Subscription[]; compact?: boolean }>()
const { t } = useI18n()
const { rows, busy, completed, issues, statuses, run, dismiss } = useSubscriptionJobs()
</script>
<template>
  <section
    v-if="rows.length"
    class="mb-3 space-y-2 rounded-control border border-border bg-bg-secondary p-3 text-sm"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <strong role="status">
        {{ t('managed.jobs.progress', { done: completed, total: rows.length, issues }) }}
      </strong>
      <Button
        v-if="!busy"
        variant="ghost"
        size="sm"
        @click="dismiss"
      >
        {{ t('common.close') }}
      </Button>
    </div>
    <progress
      v-if="busy"
      :aria-label="t('subscriptions.updateAll')"
      class="block h-1.5 w-full accent-primary"
      :max="rows.length"
      :value="completed"
    />
    <ul class="max-h-52 divide-y divide-border overflow-auto">
      <template
        v-for="row in rows"
        :key="row.id"
      >
        <li
          v-if="!compact || statuses[row.id]?.state === 'error'"
          class="flex flex-wrap items-center justify-between gap-2 py-2"
        >
          <strong class="min-w-0 break-all">{{ row.name }}</strong>
          <span
            :class="statuses[row.id]?.state === 'error' ? 'text-warning' : 'text-text-secondary'"
          >
            {{ statuses[row.id]?.message }}
          </span>
          <Button
            v-if="statuses[row.id]?.retry && subscriptions.some((s) => s.id === row.id)"
            variant="secondary"
            size="sm"
            :disabled="busy"
            @click="
              run(
                subscriptions.filter((s) => s.id === row.id),
                true,
              )
            "
          >
            {{ t('managed.jobs.retry') }}
          </Button>
          <RouterLink
            v-if="row.phase === 'restart_failed'"
            class="text-primary underline"
            to="/dashboard/overview"
          >
            {{ t('managed.ux.service') }}
          </RouterLink>
        </li>
      </template>
    </ul>
  </section>
</template>
