<script setup lang="ts">
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
/**
 * sing-box's process state, and the controls for it, for the Overview page.
 *
 * Lifted out of Overview.vue, which owned this card's fetch, its three
 * lifecycle handlers and its formatting while the four cards beside it were
 * self-contained components. The view is now just the grid — every tile fetches
 * what it renders, so adding the next one costs a line rather than another
 * block of state at the top of the page.
 *
 * The links at the bottom are deliberately the places you go next when
 * this card says something is wrong: core installation, log settings, the live log, and the
 * raw config the whole panel is an editor for.
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { useServiceStore } from './store'
import SaveFeedback from '../../shared/ui/SaveFeedback.vue'
import { useInlineSave } from '../../shared/ui/useInlineSave'
import Button from '../../shared/ui/Button.vue'
import { serviceControlService } from './client'
import { formatRelativeTime } from '../../shared/relativeTime'
import {
  ArrowPathIcon,
  Cog6ToothIcon,
  CodeBracketIcon,
  CommandLineIcon,
  DocumentTextIcon,
} from '@heroicons/vue/24/outline'

const serviceStore = useServiceStore()
const { status } = storeToRefs(serviceStore)
const { saving: actionLoading, saveError, savedMessage, persist } = useInlineSave()
const loading = ref(false)
const { t, locale } = useI18n()

// "14 minutes ago", derived from the process start time the backend reports.
const lastStartedRelative = computed(() => {
  const ts = status.value?.started_at
  if (!ts) return ''
  return formatRelativeTime(ts * 1000, locale.value)
})

// Absolute timestamp for the tooltip on the relative label.
const lastStartedAbsolute = computed(() => {
  const ts = status.value?.started_at
  if (!ts) return ''
  return new Date(ts * 1000).toLocaleString(locale.value)
})

const statusColor = computed(() => {
  if (!status.value) return 'text-gray-500'
  switch (status.value.status) {
    case 'running':
      return 'text-success'
    case 'stopped':
      return 'text-danger'
    default:
      return 'text-warning'
  }
})

// Translate the known backend status words; fall back to the raw value for
// anything we don't have a key for.
const statusLabel = computed(() => {
  const s = status.value?.status
  if (s === 'running') return t('overview.status.running')
  if (s === 'stopped') return t('overview.status.stopped')
  if (s === 'unknown') return t('overview.status.unknown')
  return s ?? ''
})

// Status icon was a dead switch returning the same bullet for every case;
// keep one constant. If we want distinct glyphs per state later, restore
// per-case logic here.
const statusIcon = '●'

const fetchStatus = async () => {
  loading.value = true
  try {
    await serviceStore.fetch()
  } finally {
    loading.value = false
  }
}

/**
 * The three lifecycle actions differ only in which call they make and what they
 * say, so they share one runner: each refetches on success, and each reports
 * through `notify` rather than leaving a failed start looking like a no-op.
 */
async function runAction(action: () => Promise<unknown>, successKey: string, failureKey: string) {
  await persist(
    async () => {
      await action()
      await fetchStatus()
    },
    t(successKey),
    t(failureKey),
  )
}

const handleStart = () =>
  runAction(
    () => serviceControlService.startService(),
    'overview.toast.startedOk',
    'overview.toast.startFailed',
  )

const handleStop = () =>
  runAction(
    () => serviceControlService.stopService(),
    'overview.toast.stoppedOk',
    'overview.toast.stopFailed',
  )

const handleRestart = () =>
  runAction(
    () => serviceControlService.restartService(),
    'overview.toast.restartedOk',
    'overview.toast.restartFailed',
  )

onMounted(fetchStatus)
</script>

<template>
  <div class="bg-white dark:bg-slate-800 p-4 rounded-surface shadow-surface">
    <div
      class="mb-2 flex flex-col gap-2 max-md:flex-row max-md:items-center max-md:justify-between"
    >
      <h3 class="text-lg font-semibold text-gray-700 dark:text-gray-300">
        {{ $t('overview.serviceStatus') }}
      </h3>
      <div
        v-if="status"
        class="flex items-center gap-2 max-md:gap-1"
      >
        <span
          :class="statusColor"
          class="text-base leading-none"
        >
          {{ statusIcon }}
        </span>
        <span
          :class="statusColor"
          class="text-lg max-md:text-sm font-bold capitalize"
        >
          {{ serviceStore.error ? $t('overview.status.unknown') : statusLabel }}
        </span>
      </div>
    </div>

    <div
      v-if="loading && !status"
      class="flex items-center justify-center py-3"
    >
      <div class="animate-spin rounded-pill h-6 w-6 border-b-2 border-primary-600"></div>
    </div>

    <div
      v-else-if="status"
      class="space-y-2"
    >
      <div
        v-if="status.pid || status.uptime || lastStartedRelative || status.version"
        class="grid gap-2 max-md:grid-cols-2 max-md:gap-1 max-md:wrap-anywhere"
      >
        <div
          v-if="status.pid"
          class="text-xs text-gray-600 dark:text-gray-400"
        >
          <p>
            <span class="font-semibold">{{ $t('overview.pid') }}:</span>
            {{ status.pid }}
          </p>
        </div>

        <div
          v-if="status.uptime"
          class="text-xs text-gray-600 dark:text-gray-400"
        >
          <p>
            <span class="font-semibold">{{ $t('overview.uptime') }}:</span>
            {{ status.uptime }}
          </p>
        </div>

        <div
          v-if="lastStartedRelative"
          class="text-xs text-gray-600 dark:text-gray-400"
        >
          <p>
            <span class="font-semibold">{{ $t('overview.lastStarted') }}:</span>
            <TooltipTarget
              as="span"
              :text="lastStartedAbsolute"
            >
              {{ lastStartedRelative }}
            </TooltipTarget>
          </p>
        </div>

        <div
          v-if="status.version"
          class="text-xs text-gray-600 dark:text-gray-400"
        >
          <p>
            <span class="font-semibold">{{ $t('overview.version') }}:</span>
            {{ status.version }}
          </p>
        </div>
      </div>
      <div
        class="service-actions grid grid-cols-3 gap-2 pt-2 border-t border-gray-200 dark:border-gray-700"
      >
        <Button
          @click="handleStart"
          :disabled="status.status === 'running' || actionLoading"
          variant="success"
          size="sm"
          action
          class="text-xs"
        >
          {{ $t('common.start') }}
        </Button>

        <Button
          @click="handleStop"
          :disabled="status.status === 'stopped' || actionLoading"
          variant="danger"
          size="sm"
          action
          class="text-xs"
        >
          {{ $t('common.stop') }}
        </Button>

        <Button
          @click="handleRestart"
          :disabled="status.status === 'stopped' || actionLoading"
          variant="primary"
          size="sm"
          action
          class="text-xs"
        >
          {{ $t('common.restart') }}
        </Button>
        <Button
          :aria-label="$t('overview.refreshStatus')"
          :title="$t('overview.refreshStatus')"
          @click="fetchStatus"
          :disabled="loading || actionLoading"
          :loading="loading"
          variant="secondary"
          size="sm"
          action
          class="service-refresh col-span-full w-full text-xs"
        >
          <ArrowPathIcon
            aria-hidden="true"
            class="hidden size-4"
          />
          <span>{{ $t('overview.refreshStatus') }}</span>
        </Button>
      </div>

      <SaveFeedback
        :error="saveError || (serviceStore.error ? $t('overview.toast.fetchFailed') : '')"
        :message="savedMessage"
      />

      <!-- Wraps rather than scrolls: three links do not fit one column at the
           narrow end of the grid. -->
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <RouterLink
          to="/dashboard/settings#sing-box-core"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 transition-colors"
        >
          <Cog6ToothIcon class="h-4 w-4" />
          {{ $t('workspace.core.title') }}
        </RouterLink>
        <RouterLink
          :to="{ name: 'DashboardLog' }"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 transition-colors"
        >
          <DocumentTextIcon class="h-4 w-4" />
          {{ $t('overview.logSettings') }}
        </RouterLink>
        <RouterLink
          :to="{ name: 'DashboardLogs' }"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 transition-colors"
        >
          <CommandLineIcon class="h-4 w-4" />
          {{ $t('overview.realtimeLog') }}
        </RouterLink>
        <!--
          The raw config.json, in the Monaco editor. Reached from here because a
          service that will not start is usually answered by reading the file
          the form wrote — and because some edits (a key no form covers, a
          hand-merged block) are only possible there.
        -->
        <RouterLink
          :to="{ name: 'DashboardConfig' }"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 transition-colors"
        >
          <CodeBracketIcon class="h-4 w-4" />
          {{ $t('overview.rawConfig') }}
        </RouterLink>
      </div>
    </div>
    <div
      v-else
      class="space-y-2"
    >
      <p
        role="alert"
        class="text-sm text-danger"
      >
        {{ $t('overview.toast.fetchFailed') }}
      </p>
      <Button
        variant="secondary"
        @click="fetchStatus"
      >
        {{ $t('common.refresh') }}
      </Button>
    </div>
  </div>
</template>
