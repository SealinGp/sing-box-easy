<script setup lang="ts">
import { computed, useId } from 'vue'
import { CpuChipIcon } from '@heroicons/vue/24/outline'
import type { MapNode, MapItem, FlowLink } from '../utils/flowProjection'
const props = defineProps<{
  nodes: MapNode[]
  plotted: FlowLink[]
  paused: boolean
  focus: boolean
  matchIds: Set<number>
  locked?: string
}>()
defineEmits<{
  hover: [item: MapItem | undefined]
  pin: [item: MapItem, event: Event]
  node: [node: MapNode, event: Event]
}>()
const height = computed(() => props.nodes.reduce((max, node) => Math.max(max, node.y + 26), 100))
const pattern = useId()
function shortLabel(label: string, limit: number) {
  const characters = Array.from(label)
  return characters.length > limit ? characters.slice(0, limit - 1).join('') + '…' : label
}
</script>
<template>
  <div
    class="overflow-x-auto"
    tabindex="0"
    :aria-label="$t('routeFlow.map.scroll')"
  >
    <svg
      :viewBox="`0 0 1030 ${height}`"
      class="mx-auto block w-full min-w-[820px] max-w-[1060px]"
      :aria-label="$t('routeFlow.map.description')"
    >
      <defs>
        <pattern
          :id="pattern"
          width="18"
          height="18"
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx="1"
            cy="1"
            r=".9"
            class="fill-current text-text-secondary opacity-15"
          />
        </pattern>
      </defs>
      <rect
        width="100%"
        height="100%"
        :fill="`url(#${pattern})`"
      />
      <g
        v-for="l in plotted"
        :key="l.key"
        :class="[
          l.color,
          'group cursor-pointer outline-none focus-visible:opacity-100 transition-opacity motion-reduce:transition-none',
          focus && !l.active ? 'opacity-10' : 'opacity-100',
        ]"
        tabindex="0"
        role="button"
        :aria-label="$t('routeFlow.map.inspect', { path: l.name })"
        :aria-pressed="locked === l.key"
        @pointerenter="$emit('hover', l)"
        @pointerleave="$emit('hover', undefined)"
        @focus="$emit('hover', l)"
        @blur="$emit('hover', undefined)"
        @click="$emit('pin', l, $event)"
        @keydown.enter.prevent="$emit('pin', l, $event)"
        @keydown.space.prevent="$emit('pin', l, $event)"
      >
        <title>{{ $t('routeFlow.map.inspect', { path: l.name }) }}</title>
        <path
          :d="l.d"
          fill="none"
          class="stroke-primary opacity-0 group-focus-visible:opacity-100"
          :stroke-width="l.width + 5"
        />
        <path
          :d="l.d"
          fill="none"
          stroke="currentColor"
          :stroke-width="l.width + 0.35"
          opacity=".18"
        />
        <path
          :d="l.d"
          fill="none"
          stroke="currentColor"
          :stroke-width="l.width"
          stroke-linecap="round"
          stroke-dasharray="4 11"
          class="pulse-route"
          :style="{
            animationDuration: l.duration + 's',
            animationDirection: l.reverse ? 'reverse' : 'normal',
            animationPlayState: paused || l.idle || !l.active ? 'paused' : 'running',
          }"
        />
        <path
          :d="l.d"
          fill="none"
          stroke="transparent"
          stroke-width="17"
        />
      </g>
      <g
        v-for="n in nodes"
        :key="n.key"
        :transform="`translate(${n.x} ${n.y})`"
        :class="[
          n.color,
          'group cursor-pointer outline-none transition-opacity motion-reduce:transition-none',
          focus && !n.ids.some((i) => matchIds.has(i)) ? 'opacity-20' : 'opacity-100',
        ]"
        tabindex="0"
        role="button"
        :aria-pressed="locked === n.key"
        :aria-label="n.name"
        :aria-haspopup="n.outboundGroup ? 'dialog' : undefined"
        @pointerenter="$emit('hover', n)"
        @pointerleave="$emit('hover', undefined)"
        @focus="$emit('hover', n)"
        @blur="$emit('hover', undefined)"
        @click="$emit('node', n, $event)"
        @keydown.enter.prevent="$emit('node', n, $event)"
        @keydown.space.prevent="$emit('node', n, $event)"
      >
        <title>{{ n.name }} {{ n.hint }}</title>
        <template v-if="n.kind === 'leaf'">
          <rect
            x="-9"
            y="-11"
            width="148"
            height="22"
            fill="transparent"
          />
          <circle
            r="4"
            class="fill-current group-focus-visible:stroke-primary"
          />
          <text
            x="9"
            :y="n.key.startsWith('device/') ? -8 : 4"
            class="fill-text-primary text-[11px] group-hover:underline group-focus-visible:underline"
          >
            {{ shortLabel(n.name, 18) }}
          </text>
        </template>
        <template v-else>
          <rect
            x="-50"
            y="-17"
            width="100"
            height="34"
            rx="7"
            class="fill-bg-secondary stroke-current"
            :stroke-width="n.kind === 'hub' ? 2.5 : 1.4"
          />
          <svg
            v-if="n.kind === 'hub'"
            x="-43"
            y="-10"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <CpuChipIcon />
          </svg>
          <text
            :x="n.kind === 'hub' ? 7 : 0"
            y="-2"
            text-anchor="middle"
            class="fill-text-primary text-[12px] font-semibold group-focus-visible:underline"
          >
            {{ shortLabel(n.name, 10) }}
          </text>
          <text
            y="11"
            text-anchor="middle"
            class="fill-text-secondary text-[10px]"
          >
            {{ shortLabel(n.hint, 12) }}
          </text>
        </template>
      </g>
    </svg>
  </div>
</template>
<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .pulse-route {
    animation: traffic-pulse 1s linear infinite;
  }
}
@keyframes traffic-pulse {
  to {
    stroke-dashoffset: -15;
  }
}
</style>
