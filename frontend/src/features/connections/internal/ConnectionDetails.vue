<script setup lang="ts">
import CopyIcon from '../../../shared/ui/CopyIcon.vue'
import { computed, inject } from 'vue'
import { endpoint } from '../connectionFlow'
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
/**
 * One connection in full — everything its row had to truncate.
 *
 * Rendered INSIDE the table, directly under the row that was clicked (see
 * ConnectionsTable). It used to be a drawer on the right edge: click in the
 * middle of the screen, read the answer at the far side. The detail belongs to
 * the row, so it opens at the row.
 */
import Button from '../../../shared/ui/Button.vue'
import { displayName } from '../../../shared/outboundName'
import { formatBytes } from '../../../shared/formatBytes'
import { formatRate } from '../../../shared/flowOverlay'
import { durationOf, formatDuration, type TrackedConnection } from '../connectionsTable'
import { FOCUS_PAGES, focusLink, splitRuleByRuleSets } from '../../../shared/focusTarget'
import { connectionContextKey, traceKey } from '../context'

const props = defineProps<{
  canClose?: boolean
  readOnly?: boolean
  connection: TrackedConnection
  label: string
  now: number
  closing: boolean
}>()

const source = computed(() => endpoint(props.connection.source_ip, props.connection.source_port))
const destination = computed(() =>
  endpoint(props.connection.destination_ip, props.connection.destination_port),
)

const emit = defineEmits<{ (e: 'dismiss'): void; (e: 'close'): void }>()

// The read-only lab supplies its own chain slot and has no live catalogs.
const showTrace = inject(traceKey, null)
const context = inject(connectionContextKey, null)
const emptyRuleSets = new Set<string>()
</script>

<template>
  <div
    class="detail flex flex-col gap-2.5 whitespace-normal"
    :aria-label="$t('connections.details.title')"
  >
    <dl
      class="m-0 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-5 gap-y-2 [&_dt]:text-[11px] [&_dt]:text-text-secondary [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:[overflow-wrap:anywhere] [&_dd]:text-[13px] [&_dd]:text-text-primary"
    >
      <div>
        <dt>{{ $t('connections.details.source') }}</dt>
        <dd class="flex items-center gap-1 tabular-nums">
          <span>
            <template v-if="label">{{ label }} ·</template>
            {{ source }}
          </span>
          <CopyIcon
            v-if="connection.source_ip"
            :text="source"
            :label="$t('connections.copySource')"
            class="shrink-0"
          />
        </dd>
      </div>
      <div>
        <dt>{{ $t('connections.details.destination') }}</dt>
        <dd class="flex items-center gap-1 tabular-nums">
          <span>{{ destination }}</span>
          <CopyIcon
            v-if="connection.destination_ip"
            :text="destination"
            :label="$t('connections.copyDestination')"
            class="shrink-0"
          />
        </dd>
      </div>
      <div>
        <dt>{{ $t('connections.details.inbound') }}</dt>
        <dd>{{ connection.inbound }} · {{ connection.network }}</dd>
      </div>
      <div>
        <dt>{{ $t('connections.details.speed') }}</dt>
        <dd class="tabular-nums">
          ↓ {{ formatRate(connection.down_rate) }}/s · ↑ {{ formatRate(connection.up_rate) }}/s
        </dd>
      </div>
      <div v-if="!readOnly || connection.start || connection.upload || connection.download">
        <dt>{{ $t('connections.details.traffic') }}</dt>
        <dd class="tabular-nums">
          ↓ {{ formatBytes(connection.download) }} · ↑ {{ formatBytes(connection.upload) }}
        </dd>
      </div>
      <div v-if="!readOnly || connection.start">
        <dt>{{ $t('connections.details.duration') }}</dt>
        <dd class="tabular-nums">{{ formatDuration(durationOf(connection, now)) }}</dd>
      </div>
      <div v-if="connection.process_path">
        <dt>{{ $t('connections.details.process') }}</dt>
        <dd class="font-mono text-xs">{{ connection.process_path }}</dd>
      </div>
      <div class="col-span-full">
        <dt>{{ $t('connections.details.chain') }}</dt>
        <dd>
          <template
            v-for="(hop, index) in connection.chains"
            :key="index"
          >
            <span
              v-if="index"
              class="text-gray-400"
            >
              →
            </span>
            <slot
              name="chain-hop"
              :hop="hop"
            >
              <component
                :is="context.proxyInspector"
                v-if="!readOnly && context?.isGroup(hop)"
                :name="hop"
              />
              <ProxyLink
                v-else-if="!readOnly"
                :tag="hop"
              >
                {{ displayName(hop) }}
              </ProxyLink>
              <span
                v-else
                :title="hop"
              >
                {{ displayName(hop) }}
              </span>
            </slot>
          </template>
        </dd>
      </div>
      <div class="col-span-full">
        <dt>{{ $t('connections.details.rule') }}</dt>
        <dd class="font-mono text-xs">
          <template
            v-for="(part, index) in splitRuleByRuleSets(
              connection.rule,
              context?.ruleSetTags.value ?? emptyRuleSets,
            )"
            :key="index"
          >
            <RouterLink
              v-if="!readOnly && part.ruleSet"
              :to="focusLink(FOCUS_PAGES.ruleSets, part.ruleSet)"
              :title="$t('connections.details.openRuleSet', { name: part.ruleSet })"
              class="detail-link text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-current"
            >
              {{ part.text }}
            </RouterLink>
            <template v-else>{{ part.text }}</template>
          </template>
        </dd>
      </div>
    </dl>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="!readOnly && showTrace"
        size="sm"
        variant="secondary"
        @click="showTrace(connection, label)"
      >
        {{ $t('lifecycle.trace') }}
      </Button>
      <button
        v-if="!connection.closed && (!readOnly || canClose)"
        type="button"
        class="rounded-control border border-red-400 px-3 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60 dark:hover:bg-red-950/40"
        :disabled="closing"
        @click="emit('close')"
      >
        {{ $t('connections.details.close') }}
      </button>
      <button
        type="button"
        class="rounded-control border border-gray-300 px-3 py-1 text-xs text-gray-700 hover:border-primary-500 dark:border-gray-600 dark:text-gray-300"
        @click="emit('dismiss')"
      >
        {{ $t('connections.details.dismiss') }}
      </button>
    </div>
  </div>
</template>
