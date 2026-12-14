<script setup lang="ts">
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
import { computed } from 'vue'
import { ChevronRightIcon, PencilSquareIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
import type { ConnectionLayout } from '../useConnectionPresentation'
import { endpoint } from '../connectionFlow'
import { hostOf, exitOf, leafOf, type TrackedConnection } from '../connectionsTable'
import { displayName } from '../../../shared/outboundName'
import { formatRate } from '../../../shared/flowOverlay'

const props = defineProps<{
  readOnly?: boolean
  row: TrackedConnection
  label: string
  selected: boolean
  closing: boolean
  fullChain: boolean
  layout: ConnectionLayout
  grouped: boolean
  closeError?: string
}>()
const emit = defineEmits<{
  select: [id: string]
  close: [id: string]
  rename: [ip: string, target: HTMLElement]
}>()
const hops = computed(() =>
  props.fullChain ? props.row.chains : [exitOf(props.row), leafOf(props.row)].filter(Boolean),
)
</script>

<template>
  <article
    class="connection-flow-row [&.list]:grid [&.list]:grid-cols-[minmax(0,1fr)_auto] group/connection relative min-w-0 border-b border-border [&.selected]:bg-primary/8 [&.closed]:text-text-secondary [&.cards]:border [&.cards]:rounded-lg [&.cards]:bg-bg-secondary [&.cards.selected]:border-primary [&.cards.selected]:bg-[color-mix(in_srgb,var(--color-primary)_6%,var(--color-bg-secondary))] [&_strong]:font-medium [&_small]:text-[10px] [&_small]:text-text-secondary"
    :class="[layout, { selected, closed: row.closed, grouped }]"
    :data-connection-id="row.id"
  >
    <div
      v-if="layout === 'cards' && !grouped"
      class="card-device flex min-w-0 items-baseline gap-2 pt-[9px] pr-16 pl-3 text-[11px] [&_strong]:truncate [&_small]:truncate"
    >
      <strong :title="row.source_ip">{{ label || row.source_ip }}</strong>
      <small v-if="label">{{ row.source_ip }}</small>
    </div>
    <TooltipTarget
      v-if="layout === 'cards' && !row.closed && !readOnly"
      as="button"
      type="button"
      class="card-close absolute grid place-items-center size-7 p-1.5 rounded-[5px] z-1 text-text-secondary right-[3px] top-[3px] hover:text-danger hover:bg-danger/8 disabled:opacity-40 disabled:cursor-wait"
      :disabled="closing"
      :text="$t('connections.closeOne', { host: hostOf(row) })"
      :aria-label="$t('connections.closeOne', { host: hostOf(row) })"
      @click="emit('close', row.id)"
    >
      <XMarkIcon />
    </TooltipTarget>
    <div
      class="relative flow-line min-w-0 col-start-1 row-start-1 grid grid-cols-[13px_minmax(100px,1fr)_18px_minmax(140px,1.4fr)_35px_minmax(80px,1fr)_92px_85px] items-center gap-[9px] w-full min-h-[35px] px-3 py-[5px] text-left text-[12px] focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 focus-visible:rounded-md group-[:where(.grouped.list)]/connection:grid-cols-[13px_64px_18px_minmax(140px,1.4fr)_35px_minmax(80px,1fr)_92px_85px] group-[.cards]/connection:grid-cols-[55px_25px_minmax(0,1fr)_auto] group-[.cards]/connection:gap-2 group-[.cards]/connection:p-3 group-[.cards]/connection:min-h-[82px] group-[.cards.grouped]/connection:pt-6 group-[.list]/connection:max-[1050px]:grid-cols-[13px_minmax(70px,0.8fr)_14px_minmax(100px,1.3fr)_30px_minmax(70px,0.8fr)_85px] group-[.list]/connection:max-[1050px]:gap-1.5 group-[.list]/connection:max-[650px]:grid-cols-[13px_minmax(60px,0.9fr)_12px_minmax(100px,1.3fr)] group-[.list]/connection:max-[650px]:min-h-[54px] group-[.list]/connection:max-[650px]:gap-x-1.5 group-[.list]/connection:max-[650px]:gap-y-1 group-[.list]/connection:max-[650px]:px-[9px] group-[.list]/connection:max-[650px]:py-[7px]"
    >
      <button
        type="button"
        class="absolute inset-0 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :aria-label="
          $t('connections.details.title') + ' · ' + endpoint(hostOf(row), row.destination_port)
        "
        :aria-expanded="selected"
        @click="emit('select', row.id)"
      />
      <ChevronRightIcon
        class="flow-chevron justify-self-start size-[13px] text-text-secondary transition-transform duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] [&.expanded]:rotate-90 motion-reduce:transition-none group-[.cards]/connection:hidden"
        :class="{ expanded: selected }"
      />
      <span
        class="flow-source min-w-0 truncate tabular-nums group-[.cards]/connection:col-start-1 group-[.cards]/connection:row-start-1 group-[.cards]/connection:flex group-[.cards]/connection:flex-col group-[.cards]/connection:gap-1"
        :title="endpoint(row.source_ip, row.source_port)"
      >
        <small v-if="layout === 'cards'">{{ $t('connections.columns.sourcePort') }}</small>
        <span v-if="layout === 'list' && !grouped">{{ label || row.source_ip }}</span>
        <strong>{{ grouped || layout === 'cards' || label ? `:${row.source_port}` : '' }}</strong>
        <small v-if="layout === 'list' && !grouped && !label">:{{ row.source_port }}</small>
      </span>
      <span
        class="flow-bridge text-primary group-[.cards]/connection:col-start-2 group-[.cards]/connection:row-start-1 group-[.cards]/connection:self-end"
        aria-hidden="true"
      >
        →
      </span>
      <span
        class="flow-target min-w-0 truncate group-[.cards]/connection:col-[3/5] group-[.cards]/connection:row-start-1 group-[.cards]/connection:flex group-[.cards]/connection:flex-col group-[.cards]/connection:gap-1 [&_strong]:truncate [&_small]:truncate"
      >
        <strong :title="endpoint(hostOf(row), row.destination_port)">
          {{ endpoint(hostOf(row), row.destination_port) }}
        </strong>
        <small v-if="layout === 'cards'">
          {{ endpoint(row.destination_ip, row.destination_port) }}
        </small>
      </span>
      <span
        class="flow-protocol text-[10px] text-text-secondary group-[.cards]/connection:col-start-2 group-[.cards]/connection:row-start-1 group-[.cards]/connection:text-[8px] group-[.cards]/connection:self-start group-[.list]/connection:max-[650px]:col-start-2 group-[.list]/connection:max-[650px]:row-start-2"
      >
        {{ row.network.toUpperCase() }}
      </span>
      <span
        class="flow-footer contents group-[.cards]/connection:col-span-full group-[.cards]/connection:row-start-2 group-[.cards]/connection:flex group-[.cards]/connection:gap-2 group-[.cards]/connection:items-center group-[.cards]/connection:min-w-0"
      >
        <span
          class="flow-route truncate text-primary text-[11px] group-[.cards]/connection:flex-1 group-[.cards]/connection:col-[1/3] group-[.cards]/connection:row-start-2 group-[.cards]/connection:text-[10px] group-[.list]/connection:max-[650px]:hidden"
          :title="row.chains.join(' → ')"
        >
          <template
            v-for="(hop, index) in hops"
            :key="index"
          >
            <template v-if="index">{{ fullChain ? ' → ' : ' · ' }}</template>
            <span v-if="readOnly">{{ displayName(hop) }}</span>
            <ProxyLink
              v-else
              :tag="hop"
              class="relative"
            >
              {{ displayName(hop) }}
            </ProxyLink>
          </template>
          <template v-if="!hops.length">–</template>
        </span>
        <span
          class="flow-down text-right whitespace-nowrap text-[11px] tabular-nums group-[.cards]/connection:shrink-0 group-[.cards]/connection:col-start-3 group-[.cards]/connection:row-start-2 group-[.list]/connection:max-[650px]:col-start-4 group-[.list]/connection:max-[650px]:row-start-2"
          :aria-label="$t('connections.columns.downRate')"
        >
          {{ row.closed ? $t('connections.closedBadge') : `↓ ${formatRate(row.down_rate)}/s` }}
        </span>
        <span
          class="flow-up text-right whitespace-nowrap text-[11px] tabular-nums text-text-secondary group-[.cards]/connection:shrink-0 group-[.cards]/connection:col-start-4 group-[.cards]/connection:row-start-2 group-[.list]/connection:max-[1050px]:hidden"
          :aria-label="$t('connections.columns.upRate')"
        >
          {{ row.closed ? '' : `↑ ${formatRate(row.up_rate)}/s` }}
        </span>
      </span>
    </div>
    <TooltipTarget
      v-if="!grouped && !readOnly"
      as="button"
      type="button"
      class="device-edit grid place-items-center size-7 p-1.5 rounded-[5px] z-1 text-text-secondary group-[.cards]/connection:absolute group-[.cards]/connection:right-[27px] group-[.cards]/connection:top-[3px] group-[.list]/connection:col-start-2 group-[.list]/connection:row-start-1 group-[.list]/connection:self-center group-[.list]/connection:mr-1 hover:text-primary hover:bg-bg-secondary"
      :text="$t('connections.deviceName.edit')"
      :aria-label="$t('connections.deviceName.edit')"
      @click="emit('rename', row.source_ip, $event.currentTarget as HTMLElement)"
    >
      <PencilSquareIcon />
    </TooltipTarget>
    <p
      v-if="closeError"
      role="alert"
      class="close-error col-span-full px-3 pt-[5px] pb-2.5 text-[12px] text-danger [overflow-wrap:anywhere]"
    >
      {{ closeError }}
    </p>
  </article>
</template>
