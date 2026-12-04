<script setup lang="ts">
import { RouterLink } from 'vue-router'
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  SignalIcon,
} from '@heroicons/vue/24/outline'

defineProps<{
  running: boolean
  liveEnabled: boolean
  refreshing: boolean
  expanded: boolean
  routePage: string
}>()
const emit = defineEmits<{ toggleLive: []; toggleExpanded: []; refresh: [] }>()
</script>

<template>
  <div class="flex items-start justify-between gap-3 mb-1">
    <h3 class="text-lg font-semibold text-gray-700 dark:text-gray-300">
      {{ $t('routeFlow.title') }}
    </h3>
    <div class="flex items-center gap-3 flex-shrink-0">
      <!--
          Live: light the expected drawing with real connections. Disabled
          while sing-box is stopped — the data comes from sing-box's own API,
          so there is nothing to show and the click would only fail.
        -->
      <button
        type="button"
        role="switch"
        :aria-checked="liveEnabled"
        class="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-md border transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        :class="
          liveEnabled
            ? 'bg-primary-600 border-primary-600 text-white hover:bg-primary-700'
            : 'border-gray-300 dark:border-slate-600 text-gray-600 dark:text-gray-300 hover:border-primary-400 hover:text-primary-600 dark:hover:text-primary-400'
        "
        :disabled="!running"
        :title="
          !running
            ? $t('routeFlow.live.needsRunning')
            : liveEnabled
              ? $t('routeFlow.live.on')
              : $t('routeFlow.live.off')
        "
        @click="emit('toggleLive')"
      >
        <span
          class="h-1.5 w-1.5 rounded-full"
          :class="liveEnabled ? 'bg-emerald-500' : 'bg-gray-400'"
        ></span>
        <SignalIcon class="h-3.5 w-3.5" />
        {{ $t('routeFlow.live.toggle') }}
      </button>
      <!--
          View chrome, grouped tight. Three clusters at gap-3 — the Live mode
          toggle, these two icon buttons, then the link away — is what stops the
          header reading as one undifferentiated row of six controls. Zoom used
          to sit here and now floats on the diagram, which is both where it acts
          and one fewer thing competing at this level.
        -->
      <div class="inline-flex items-center gap-1">
        <button
          type="button"
          class="inline-flex items-center p-1 rounded text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
          :disabled="refreshing"
          :title="$t('routeFlow.refresh')"
          :aria-label="$t('routeFlow.refresh')"
          @click="emit('refresh')"
        >
          <ArrowPathIcon
            class="h-4 w-4"
            :class="refreshing ? 'animate-spin' : ''"
          />
        </button>
        <button
          type="button"
          class="inline-flex items-center p-1 rounded text-gray-500 hover:text-gray-700 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-slate-700 transition-colors"
          data-flow-expand
          :title="expanded ? $t('routeFlow.fullWindow.exit') : $t('routeFlow.fullWindow.enter')"
          :aria-label="
            expanded ? $t('routeFlow.fullWindow.exit') : $t('routeFlow.fullWindow.enter')
          "
          :aria-pressed="expanded"
          @click="emit('toggleExpanded')"
        >
          <ArrowsPointingInIcon
            v-if="expanded"
            class="h-4 w-4"
          />
          <ArrowsPointingOutIcon
            v-else
            class="h-4 w-4"
          />
        </button>
      </div>
      <RouterLink
        :to="routePage"
        class="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 transition-colors"
      >
        {{ $t('routeFlow.openRoute') }}
        <ArrowTopRightOnSquareIcon class="h-3.5 w-3.5" />
      </RouterLink>
    </div>
  </div>
</template>
