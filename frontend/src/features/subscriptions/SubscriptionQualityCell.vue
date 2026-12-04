<script setup lang="ts">
/**
 * A subscription's quality summary: latest availability + latency, and the
 * way into the history.
 *
 * Its own component rather than markup inside the table, because the row's
 * three states (measured / never probed / probing off) each need their own
 * treatment, and a single figure is not enough to judge a provider by — so the
 * summary is a button into the trend rather than a read-only readout. It owns
 * that dialog too, so every caller gets the same rendering and interaction.
 */
import { computed, ref, watch } from 'vue'
import type { Subscription } from './model'
import type { ProbePoint } from '../../shared/probe'
import {
  availabilityRatio,
  formatAvailability,
  formatLatency,
} from '../../shared/ui/probe/probeChart'
import { qualityStepColors } from './internal/qualitySteps'
import SegmentedProgress from '../../shared/ui/SegmentedProgress.vue'
import SubscriptionQualityDialog from './internal/SubscriptionQualityDialog.vue'

const props = withDefaults(
  defineProps<{
    point?: ProbePoint
    subscription: Subscription
    size?: 'small' | 'default' | 'list'
  }>(),
  {
    size: 'default',
  },
)
const emit = defineEmits<{ refresh: []; 'update:detailVisible': [visible: boolean] }>()

const showQuality = ref(false)

function openQuality() {
  showQuality.value = true
}

// Probe Now can change the summary while the dialog is open. Refresh the
// caller's shared status map after it closes so this row shows the same sample.
watch(showQuality, (open, wasOpen) => {
  emit('update:detailVisible', open)
  if (wasOpen && !open) emit('refresh')
})

/** Availability colour: this is a health figure, so a bad one is red. */
const toneClass = computed(() => {
  if (!props.point) return 'text-gray-400 dark:text-gray-500'
  const ratio = availabilityRatio(props.point)
  if (ratio >= 0.9) return 'text-green-600 dark:text-green-400'
  if (ratio >= 0.5) return 'text-amber-600 dark:text-amber-400'
  return 'text-red-600 dark:text-red-400'
})

const latency = computed(() =>
  props.point && props.point.reachable > 0 ? formatLatency(props.point.avg_ms) : '—',
)

/**
 * Blocks coloured by how the nodes split, not by a percentage.
 *
 * percent=100 so every block renders; the colours carry the breakdown. See
 * qualityStepColors for why the green count floors rather than rounds.
 */
const stepColors = computed(() =>
  props.point ? qualityStepColors(props.point.reachable, props.point.total) : [],
)
</script>

<template>
  <button
    v-if="point"
    type="button"
    class="-m-1 cursor-pointer rounded-control p-1 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
    :class="
      size !== 'default'
        ? [
            'flex items-center gap-1 text-xs text-gray-500 hover:bg-primary-50 hover:text-primary-700 dark:text-gray-400 dark:hover:bg-primary-950/30 dark:hover:text-primary-400',
            size === 'list' ? 'w-full min-w-0' : 'flex-wrap',
          ]
        : 'flex flex-col items-start gap-0.5 hover:bg-gray-50 dark:hover:bg-gray-700/40'
    "
    :title="$t('subProbe.openDetail', { name: subscription.name })"
    :aria-label="$t('subProbe.openDetail', { name: subscription.name })"
    @click="openQuality"
  >
    <template v-if="size !== 'default'">
      <span v-if="size === 'small'">{{ $t('subProbe.column') }}:</span>
      <SegmentedProgress
        :percent="100"
        :steps="5"
        :stroke-color="stepColors"
        size="xs"
        class="shrink-0"
        :aria-label="$t('subProbe.nodesTested', { reachable: point.reachable, total: point.total })"
      />
      <span :class="size === 'list' ? 'truncate' : ''">
        <span
          class="font-medium"
          :class="toneClass"
        >
          {{ formatAvailability(point) }}
        </span>
        <span class="text-gray-400 dark:text-gray-500">
          ({{ point.reachable }}/{{ point.total }})
        </span>
        <span v-if="point.reachable > 0">· {{ latency }}</span>
      </span>
    </template>

    <template v-else>
      <span
        class="text-sm font-semibold"
        :class="toneClass"
      >
        {{ formatAvailability(point) }}
      </span>
      <SegmentedProgress
        :percent="100"
        :steps="5"
        :stroke-color="stepColors"
        size="sm"
        :aria-label="$t('subProbe.nodesTested', { reachable: point.reachable, total: point.total })"
      />
      <span class="text-xs text-gray-500 dark:text-gray-400">{{ latency }}</span>
      <span class="text-xs text-gray-400 dark:text-gray-500">
        {{ $t('subProbe.nodesTested', { reachable: point.reachable, total: point.total }) }}
      </span>
    </template>
  </button>

  <!--
    Never probed and probing-off are different states. Collapsing them would
    hide the fact that the operator turned it off, leaving a column that looks
    permanently broken.
  -->
  <button
    v-else
    type="button"
    class="cursor-pointer rounded p-1 -m-1 text-xs text-gray-300 transition-colors hover:text-primary-600 dark:text-gray-600 dark:hover:text-primary-400"
    :title="$t('subProbe.openDetail', { name: subscription.name })"
    :aria-label="$t('subProbe.openDetail', { name: subscription.name })"
    @click="openQuality"
  >
    {{ subscription.probe_enabled !== false ? $t('subProbe.never') : $t('subProbe.disabled') }}
  </button>

  <SubscriptionQualityDialog
    v-if="showQuality"
    v-model="showQuality"
    :subscription="subscription"
  />
</template>
