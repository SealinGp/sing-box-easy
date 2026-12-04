<script setup lang="ts">
import DeviceConnections from './DeviceConnections.vue'
import type { Sample } from './routeFlowSample'
import { formatRate } from '../shared/flowOverlay'
defineProps<{
  title: string
  connections: (Sample & { id: number })[]
  up: number
  down: number
  paths: string[]
  list: boolean
}>()
const selected = defineModel<number>()
defineEmits<{ dismiss: []; close: [id: number]; inspect: [group: string] }>()
</script>
<template>
  <div class="min-w-0 px-3 py-2 text-xs">
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <strong class="break-all font-semibold">{{ title }}</strong>
      <span
        role="status"
        class="tabular-nums"
      >
        {{ connections.length }} 个连接
      </span>
      <span class="text-text-secondary tabular-nums">
        ↓ {{ formatRate(down) }}/s · ↑ {{ formatRate(up) }}/s
      </span>
      <button
        class="ml-auto text-primary underline"
        @click="$emit('dismiss')"
      >
        收起
      </button>
    </div>
    <p
      v-if="!connections.length"
      class="mt-1 text-text-secondary"
    >
      没有匹配的连接
    </p>
    <template v-else>
      <p
        v-if="paths.length"
        class="mt-1 text-text-secondary"
      >
        {{ paths.slice(0, 3).join('　/　') }}
        <span v-if="paths.length > 3">· 另有 {{ paths.length - 3 }} 条路径</span>
      </p>
      <DeviceConnections
        v-if="list"
        v-model="selected"
        :connections="connections"
        @close="$emit('close', $event)"
        @inspect="$emit('inspect', $event)"
      />
    </template>
  </div>
</template>
