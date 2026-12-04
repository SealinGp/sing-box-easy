<script setup lang="ts">
import { computed } from 'vue'
import ConnectionScrollArea from '../features/connections/ConnectionScrollArea.vue'
import ConnectionFlowGroup from '../features/connections/ConnectionFlowGroup.vue'
import type { TrackedConnection } from '../features/connections/connectionsTable'
import type { Sample } from './routeFlowSample'

const props = defineProps<{ connections: (Sample & { id: number })[] }>()
const emit = defineEmits<{ close: [id: number]; inspect: [group: string] }>()
const selected = defineModel<number>()
const emptyClosing = new Set<string>()
const labels = computed(() =>
  Object.fromEntries(props.connections.map((row) => [row.sourceIp, row.device])),
)
const rows = computed<TrackedConnection[]>(() =>
  props.connections.map((row) => ({
    id: String(row.id),
    source_ip: row.sourceIp,
    source_port: String(row.sourcePort),
    destination_ip: row.destinationIp,
    destination_port: String(row.destinationPort),
    network: row.network,
    host: row.host,
    inbound: 'tun/tun-in',
    process_path: '',
    rule: row.path[1] + ' · ' + row.reason + ' → ' + row.path[2],
    chains: row.path.slice(2),
    start: 0,
    closed: false,
    closedAt: 0,
    up_rate: row.up,
    down_rate: row.down,
    upload: 0,
    download: 0,
    fresh: false,
  })),
)
function select(id: string) {
  selected.value = selected.value === Number(id) ? undefined : Number(id)
}
</script>
<template>
  <ConnectionScrollArea>
    <ConnectionFlowGroup
      can-close
      read-only
      :rows="rows"
      layout="list"
      dense
      :grouped="false"
      :settings="{ labels, fullChain: true }"
      :selected-id="String(selected ?? '')"
      :closing="emptyClosing"
      :close-errors="{}"
      :now="0"
      @select="select"
      @close="emit('close', Number($event))"
    >
      <template #chain-hop="{ hop }">
        <button
          v-if="connections.some((row) => row.path[2] === hop && hop !== '直连')"
          class="text-primary underline"
          aria-haspopup="dialog"
          @click.stop="emit('inspect', hop)"
        >
          {{ hop }}
        </button>
        <span v-else>{{ hop }}</span>
      </template>
    </ConnectionFlowGroup>
  </ConnectionScrollArea>
</template>
