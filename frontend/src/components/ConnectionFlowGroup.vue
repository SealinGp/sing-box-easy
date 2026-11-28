<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import ConnectionFlowRow from './ConnectionFlowRow.vue'
import ConnectionDetails from './ConnectionDetails.vue'
import ConnectionDetailFold from './ConnectionDetailFold.vue'
import type { ConnectionLayout } from '../composables/useConnectionPresentation'
import type { TableSettings, TrackedConnection } from '../utils/connectionsTable'

const props = defineProps<{
  rows: TrackedConnection[]; layout: ConnectionLayout; dense: boolean; grouped: boolean
  settings: TableSettings; selectedId: string; closing: ReadonlySet<string>; now: number
  closeErrors: Record<string, string>
}>()
const emit = defineEmits<{ select: [id: string]; close: [id: string]; rename: [ip: string, target: HTMLElement] }>()
const grid = ref<HTMLElement>()
const columns = ref(1)
const selected = computed(() => props.rows.find(row => row.id === props.selectedId))
const retained = shallowRef<TrackedConnection>()
watch(selected, row => { if (row) retained.value = row }, { immediate: true })
const detail = computed(() => selected.value || retained.value)
const detailRow = computed(() => {
  const index = props.rows.findIndex(row => row.id === detail.value?.id)
  return Math.floor(Math.max(0, index) / columns.value) + 2
})
let observer: ResizeObserver | undefined
function measure() {
  if (grid.value) columns.value = getComputedStyle(grid.value).gridTemplateColumns.split(' ').length || 1
}
onMounted(() => { observer = new ResizeObserver(measure); if (grid.value) observer.observe(grid.value); measure() })
watch([() => props.layout, () => props.dense], async () => { await nextTick(); measure() })
onBeforeUnmount(() => observer?.disconnect())
async function dismiss() {
  const id = props.selectedId
  emit('select', id)
  await nextTick()
  const row = [...(grid.value?.querySelectorAll<HTMLElement>('[data-connection-id]') ?? [])].find(el => el.dataset.connectionId === id)
  row?.querySelector<HTMLButtonElement>('.flow-line')?.focus({ preventScroll: true })
}
</script>
<template>
  <div ref="grid" class="connection-grid" :class="[layout, { dense }]">
    <ConnectionFlowRow v-for="row in rows" :key="row.id" :row="row" :label="settings.labels[row.source_ip] || ''"
      :selected="row.id === selectedId" :closing="closing.has(row.id)" :full-chain="settings.fullChain"
      :layout="layout" :grouped="grouped" :close-error="closeErrors[row.id]"
      @select="emit('select', $event)" @close="emit('close', $event)" @rename="(ip, target) => emit('rename', ip, target)" />
    <ConnectionDetailFold v-if="detail" :key="detail.id" :open="!!selected" class="grid-detail" :style="{ gridRow: detailRow }" @collapsed="retained = undefined">
      <div class="detail-body">
        <ConnectionDetails :connection="detail" :label="settings.labels[detail.source_ip] || ''" :now="now" :closing="closing.has(detail.id)" @dismiss="dismiss" @close="emit('close', detail.id)" />
      </div>
    </ConnectionDetailFold>
  </div>
</template>
<style scoped>
.connection-grid { display: grid; grid-template-columns: minmax(0, 1fr); }
.connection-grid.cards { grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 10px; padding: 10px; }
.connection-grid.cards.dense { grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); }
.grid-detail { grid-column: 1 / -1; min-width: 0; }
.detail-body { padding: 14px 16px; border-left: 3px solid var(--color-primary); background: color-mix(in srgb, var(--color-primary) 4%, transparent); }
.cards .detail-body { border: 1px solid var(--color-primary); border-radius: 8px; }
@media(max-width: 650px) { .detail-body { padding: 12px; } }
</style>
