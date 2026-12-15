<script setup lang="ts">
import { ref } from 'vue'
import { useRowHighlight } from '../../shared/ui/useRowHighlight'
import { type LogLevel, type splitLogLine } from './logLine'

defineProps<{
  rows: { seq: number; migration?: string; entry: ReturnType<typeof splitLogLine> }[]
}>()

const logRows = ref<HTMLElement | null>(null)
useRowHighlight(logRows, 'li[data-log-row]')

const LEVEL_BADGE: Record<LogLevel, string> = {
  fatal: 'text-white bg-red-600',
  error: 'text-red-700 bg-red-100 dark:text-red-300 dark:bg-red-900/40',
  warn: 'text-amber-700 bg-amber-100 dark:text-amber-300 dark:bg-amber-900/40',
  info: 'text-sky-700 bg-sky-100 dark:text-sky-300 dark:bg-sky-900/40',
  debug: 'text-gray-500 bg-gray-100 dark:text-gray-400 dark:bg-gray-700/60',
  trace: 'text-gray-400 bg-gray-100 dark:text-gray-500 dark:bg-gray-700/60',
}

const LEVEL_TEXT: Record<LogLevel, string> = {
  fatal: 'text-red-700 dark:text-red-300 font-semibold',
  error: 'text-red-700 dark:text-red-300',
  warn: 'text-amber-800 dark:text-amber-200',
  info: 'text-gray-900 dark:text-gray-100',
  debug: 'text-gray-500 dark:text-gray-400',
  trace: 'text-gray-400 dark:text-gray-500',
}
</script>

<template>
  <ol
    ref="logRows"
    class="divide-y divide-gray-100 dark:divide-gray-700/60"
  >
    <li
      v-for="row in rows"
      :key="row.seq"
      data-log-row
      class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 px-3 py-1.5 sm:grid-cols-[4rem_4.5rem_minmax(0,1fr)]"
    >
      <span
        class="self-start rounded px-1.5 py-px text-center text-[10px] font-semibold uppercase tracking-wide"
        :class="LEVEL_BADGE[row.entry.level]"
      >
        {{ row.entry.level }}
      </span>
      <span class="hidden text-xs tabular-nums text-gray-500 dark:text-gray-400 sm:block">
        {{ row.entry.time }}
      </span>
      <span
        class="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed"
        :class="LEVEL_TEXT[row.entry.level]"
      >
        {{ row.entry.message }}
        <RouterLink
          v-if="row.migration"
          :to="{
            path: '/dashboard/config/compatibility',
            query: { feature: row.migration, from: 'logs' },
          }"
          class="ml-2 inline-block font-sans font-medium text-primary hover:underline"
        >
          {{ $t('compatibility.review') }} →
        </RouterLink>
      </span>
    </li>
  </ol>
</template>
