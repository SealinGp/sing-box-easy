<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDownIcon, ComputerDesktopIcon, PencilSquareIcon } from '@heroicons/vue/24/outline'
import ConnectionFlowGroup from './ConnectionFlowGroup.vue'
import DeviceLabelEditor from './internal/DeviceLabelEditor.vue'
import CopyIcon from '../../shared/ui/CopyIcon.vue'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import type { ConnectionLayout } from './useConnectionPresentation'
import { groupConnections, type ConnectionView } from './connectionFlow'
import { type TableSettings, type TrackedConnection } from './connectionsTable'
import { formatRate } from '../../shared/flowOverlay'
import { useRowHighlight } from '../../shared/ui/useRowHighlight'

const props = defineProps<{
  layout: ConnectionLayout
  dense: boolean
  closeErrors: Record<string, string>
  rows: TrackedConnection[]
  mode: ConnectionView
  settings: TableSettings
  selectedId: string
  closing: ReadonlySet<string>
  now: number
}>()
const emit = defineEmits<{ select: [id: string]; close: [id: string] }>()
const editor = ref<InstanceType<typeof DeviceLabelEditor>>()
function rename(ip: string, target: HTMLElement) {
  editor.value?.show(ip, props.settings.labels[ip] || '', target)
}
const root = ref<HTMLElement | null>(null)
useRowHighlight(root, '.flow-line')
const collapsed = ref(new Set<string>())
const groups = computed(() =>
  props.mode === 'groups'
    ? groupConnections(props.rows)
    : [{ ip: '', rows: props.rows, down: 0, up: 0 }],
)
function toggle(ip: string) {
  if (collapsed.value.has(ip)) collapsed.value.delete(ip)
  else collapsed.value.add(ip)
}
watch(
  () => props.rows,
  (rows) => {
    const present = new Set(rows.map((row) => row.source_ip))
    for (const ip of collapsed.value) if (!present.has(ip)) collapsed.value.delete(ip)
  },
)
</script>

<template>
  <div
    ref="root"
    class="connections-flow relative isolate"
  >
    <section
      v-for="group in groups"
      :key="group.ip"
      class="flow-group"
    >
      <div
        v-if="mode === 'groups'"
        class="flex items-center bg-bg-secondary"
      >
        <div
          class="flow-group-heading relative flex min-w-0 w-full min-h-[42px] items-center gap-[9px] border-b border-border bg-bg-secondary px-4 py-[9px] text-left text-[12px] [&_strong]:min-w-0 [&_strong]:truncate [&_strong]:font-semibold max-[700px]:gap-1 max-[700px]:px-2 max-[700px]:py-0 max-[700px]:min-h-11"
        >
          <button
            type="button"
            class="absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            :aria-label="
              settings.labels[group.ip] ||
              group.ip ||
              $t('connections.flow.count', { n: group.rows.length })
            "
            :aria-expanded="!collapsed.has(group.ip)"
            @click="toggle(group.ip)"
          />
          <ComputerDesktopIcon class="h-4 w-4 shrink-0" />
          <span
            class="contents max-[700px]:flex max-[700px]:min-w-0 max-[700px]:flex-1 max-[700px]:flex-col"
          >
            <strong>{{ settings.labels[group.ip] || group.ip || '–' }}</strong>
            <span
              v-if="settings.labels[group.ip]"
              class="min-w-0 truncate text-text-secondary tabular-nums"
            >
              {{ group.ip }}
            </span>
          </span>
          <CopyIcon
            v-if="group.ip"
            class="relative shrink-0 max-[700px]:size-11"
            :text="group.ip"
            :label="$t('connections.copyDeviceIp', { ip: group.ip })"
          />
          <span
            class="contents max-[700px]:flex max-[700px]:shrink-0 max-[700px]:flex-col max-[700px]:items-end"
          >
            <span class="text-text-secondary tabular-nums whitespace-nowrap text-[11px]">
              {{ $t('connections.flow.count', { n: group.rows.length }) }}
            </span>
            <span
              class="ml-auto text-text-secondary tabular-nums whitespace-nowrap text-[11px] [&_span]:ml-2 max-[700px]:[&_span]:hidden"
            >
              ↓ {{ formatRate(group.down) }}/s
              <span>↑ {{ formatRate(group.up) }}/s</span>
            </span>
          </span>
          <ChevronDownIcon
            class="h-4 w-4 shrink-0 transition-transform duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] [&.collapsed]:-rotate-90 motion-reduce:transition-none"
            :class="{ collapsed: collapsed.has(group.ip) }"
          />
        </div>
        <TooltipTarget
          as="button"
          type="button"
          class="mr-2 grid size-8 max-[700px]:mr-0 max-[700px]:size-11 shrink-0 place-items-center text-text-secondary"
          :aria-label="$t('connections.deviceName.edit')"
          :text="$t('connections.deviceName.edit')"
          @click="rename(group.ip, $event.currentTarget as HTMLElement)"
        >
          <PencilSquareIcon class="h-4 w-4" />
        </TooltipTarget>
      </div>
      <div v-show="mode === 'compact' || !collapsed.has(group.ip)">
        <ConnectionFlowGroup
          :rows="group.rows"
          :layout="layout"
          :dense="dense"
          :grouped="mode === 'groups'"
          :settings="settings"
          :selected-id="selectedId"
          :closing="closing"
          :now="now"
          :close-errors="closeErrors"
          @select="emit('select', $event)"
          @close="emit('close', $event)"
          @rename="rename"
        />
      </div>
    </section>
    <DeviceLabelEditor ref="editor" />
  </div>
</template>
