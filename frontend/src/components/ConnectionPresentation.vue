<script setup lang="ts">
import type { ConnectionLayout } from '../composables/useConnectionPresentation'
defineProps<{ layout: ConnectionLayout; dense: boolean }>()
const emit = defineEmits<{ 'update:layout': [ConnectionLayout]; 'update:dense': [boolean] }>()
</script>
<template>
  <div
    class="flex flex-wrap items-center gap-1 text-xs"
    role="group"
    :aria-label="$t('connections.flow.layout')"
  >
    <button
      v-for="view in ['list', 'cards'] as const"
      :key="view"
      type="button"
      :aria-pressed="layout === view"
      class="rounded-control border border-border px-3 py-1.5"
      :class="{ 'text-primary-600 bg-primary-50 dark:bg-primary-900/30': layout === view }"
      @click="emit('update:layout', view)"
    >
      {{ $t(`connections.flow.${view}`) }}
    </button>
    <template v-if="layout === 'cards'">
      <span class="ml-2 text-text-secondary">{{ $t('connections.flow.density') }}</span>
      <button
        v-for="value in [false, true]"
        :key="String(value)"
        type="button"
        :aria-pressed="dense === value"
        class="rounded-control border border-border px-2 py-1.5"
        :class="{ 'text-primary-600 bg-primary-50 dark:bg-primary-900/30': dense === value }"
        @click="emit('update:dense', value)"
      >
        {{ $t(value ? 'connections.flow.dense' : 'connections.flow.comfortable') }}
      </button>
    </template>
  </div>
</template>
