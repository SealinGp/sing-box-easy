<script setup lang="ts">
import { ref } from 'vue'
import { ChevronRightIcon, PencilSquareIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import TooltipTarget from './TooltipTarget.vue'
import type { ConnectionLayout } from '../composables/useConnectionPresentation'
import { endpoint } from '../utils/connectionFlow'
import { hostOf, exitOf, leafOf, type TrackedConnection } from '../utils/connectionsTable'
import { displayName } from '../utils/proxyGroups'
import { formatRate } from '../utils/flowOverlay'

const props = defineProps<{
  row: TrackedConnection
  label: string
  selected: boolean
  closing: boolean
  fullChain: boolean
  layout: ConnectionLayout
  grouped: boolean
  closeError?: string
}>()
const emit = defineEmits<{ select: [id: string]; close: [id: string]; rename: [ip: string, target: HTMLElement] }>()
const trigger = ref<HTMLButtonElement | null>(null)
const chain = () => props.fullChain ? props.row.chains.map(displayName).join(' → ')
  : [exitOf(props.row), leafOf(props.row)].filter(Boolean).map(displayName).join(' · ') || '–'
</script>

<template>
  <article class="connection-flow-row" :class="[layout, { selected, closed: row.closed, grouped }]" :data-connection-id="row.id">
    <div v-if="layout === 'cards' && !grouped" class="card-device">
      <strong :title="row.source_ip">{{ label || row.source_ip }}</strong>
      <small v-if="label">{{ row.source_ip }}</small>
    </div>
    <TooltipTarget v-if="!grouped" as="button" type="button" class="device-edit" :text="$t('connections.deviceName.edit')" :aria-label="$t('connections.deviceName.edit')" @click="emit('rename', row.source_ip, $event.currentTarget as HTMLElement)"><PencilSquareIcon /></TooltipTarget>
    <TooltipTarget v-if="layout === 'cards' && !row.closed" as="button" type="button" class="card-close" :disabled="closing" :text="$t('connections.closeOne', { host: hostOf(row) })" :aria-label="$t('connections.closeOne', { host: hostOf(row) })" @click="emit('close', row.id)"><XMarkIcon /></TooltipTarget>
    <button ref="trigger" type="button" class="flow-line" :aria-expanded="selected" @click="emit('select', row.id)">
      <span class="flow-source" :title="endpoint(row.source_ip, row.source_port)">
        <small v-if="layout === 'cards'">{{ $t('connections.columns.sourcePort') }}</small>
        <span v-if="layout === 'list' && !grouped">{{ label || row.source_ip }}</span><strong>{{ grouped || layout === 'cards' || label ? `:${row.source_port}` : '' }}</strong>
        <small v-if="layout === 'list' && !grouped && !label">:{{ row.source_port }}</small>
      </span>
      <span class="flow-bridge" aria-hidden="true">→</span>
      <span class="flow-target"><strong :title="endpoint(hostOf(row), row.destination_port)">{{ endpoint(hostOf(row), row.destination_port) }}</strong><small v-if="layout === 'cards'">{{ endpoint(row.destination_ip, row.destination_port) }}</small></span>
      <span class="flow-protocol">{{ row.network.toUpperCase() }}</span>
      <span class="flow-footer"><span class="flow-route" :title="row.chains.join(' → ')">{{ chain() }}</span>
      <span class="flow-down" :aria-label="$t('connections.columns.downRate')">{{ row.closed ? $t('connections.closedBadge') : `↓ ${formatRate(row.down_rate)}/s` }}</span>
      <span class="flow-up" :aria-label="$t('connections.columns.upRate')">{{ row.closed ? '' : `↑ ${formatRate(row.up_rate)}/s` }}</span></span>
      <ChevronRightIcon class="flow-chevron" :class="{ expanded: selected }" />
    </button>
    <p v-if="closeError" role="alert" class="close-error">{{ closeError }}</p>
  </article>
</template>

<style scoped src="../style/connection-flow-row.css"></style>
