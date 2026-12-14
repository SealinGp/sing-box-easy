<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Revisions } from './client'

const props = defineProps<{ value: Revisions; historical?: boolean }>()
const { t, locale } = useI18n()
const time = (ms: number) => new Date(ms).toLocaleString(locale.value)
const revisions = computed(() => [
  { key: 'saved', hash: props.value.saved },
  { key: 'active', hash: props.value.active },
])
</script>

<template>
  <section class="space-y-2 text-sm">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="font-semibold">{{ t('lifecycle.current') }}</h3>
      <span
        class="rounded-control bg-bg-tertiary px-2 py-1 text-xs"
        :class="value.state === 'pending' ? 'text-warning' : 'text-text-secondary'"
      >
        {{ t('lifecycle.states.' + value.state) }}
      </span>
    </div>
    <dl class="flex flex-wrap gap-x-6 gap-y-1">
      <div
        v-for="item in revisions"
        :key="item.key"
        class="flex gap-2"
      >
        <dt class="text-text-secondary">{{ t('lifecycle.' + item.key) }}</dt>
        <dd class="font-mono">{{ item.hash?.slice(0, 12) || '—' }}</dd>
      </div>
    </dl>
    <p
      v-if="value.started"
      class="text-xs text-text-secondary"
    >
      {{ t('lifecycle.started') }} · {{ time(value.started * 1000) }}
    </p>
    <div
      v-if="historical || value.change || value.launch"
      class="space-y-1 border-t border-border pt-2 text-xs"
    >
      <h4 class="font-medium">{{ t(historical ? 'lifecycle.before' : 'lifecycle.latest') }}</h4>
      <div
        v-if="value.change"
        class="flex flex-wrap items-center gap-x-2 gap-y-1"
      >
        <span>{{ t('lifecycle.events.' + value.change.kind) }} · {{ time(value.change.at) }}</span>
        <code>
          {{ value.change.previous?.slice(0, 8) || '—' }} → {{ value.change.revision?.slice(0, 8) }}
        </code>
        <span
          v-if="value.change.sections?.length"
          class="text-text-secondary"
        >
          {{ value.change.sections.join(', ') }}
        </span>
        <details
          v-if="value.change.paths?.length"
          class="w-full"
        >
          <summary class="cursor-pointer font-medium text-primary focus-visible:outline-2">
            {{ t('lifecycle.paths') }}
          </summary>
          <ul class="space-y-1 break-all py-2 font-mono">
            <li
              v-for="path in value.change.paths"
              :key="path"
            >
              {{ path }}
            </li>
            <li v-if="value.change.more">{{ t('lifecycle.more') }}</li>
          </ul>
        </details>
        <RouterLink
          v-if="value.change.backup"
          class="text-primary underline"
          :to="{ path: '/dashboard/config', query: { backup: value.change.backup } }"
        >
          {{ t('downloads.backup', { id: value.change.backup }) }}
        </RouterLink>
      </div>
      <p v-if="value.launch">
        {{ t('lifecycle.events.' + value.launch.kind) }} · {{ time(value.launch.at) }}
      </p>
      <p
        v-if="historical && (!value.change || !value.launch)"
        class="text-text-secondary"
      >
        {{ t('lifecycle.gap') }}
      </p>
    </div>
  </section>
</template>
