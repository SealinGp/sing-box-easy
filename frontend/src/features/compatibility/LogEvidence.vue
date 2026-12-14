<script setup lang="ts">
import type { LogEvidence } from '../../shared/config/coreInfo'
defineProps<{ id: string; groups: LogEvidence[] }>()
</script>
<template>
  <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
    <div class="space-y-1">
      <p
        v-for="group in groups"
        :key="group.version"
        class="flex flex-wrap gap-x-3 gap-y-1 tabular-nums"
      >
        <span>{{ $t('compatibility.events', { count: group.count }) }}</span>
        <span>
          {{ $t('compatibility.producer') }} ·
          {{ group.version === 'unknown' ? $t('compatibility.unknown') : group.version }}
        </span>
        <span v-if="group.first">{{ group.first }} – {{ group.last }}</span>
      </p>
    </div>
    <RouterLink
      :to="{ path: '/dashboard/logs', query: { feature: id } }"
      class="py-1 text-sm font-medium text-primary hover:underline"
    >
      {{ $t('compatibility.logs') }} →
    </RouterLink>
  </div>
</template>
