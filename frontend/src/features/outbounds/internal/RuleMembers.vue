<script setup lang="ts">
import { computed, inject } from 'vue'
import type { Group } from '../noderules'
import { focusLink, FOCUS_PAGES } from '../../../shared/focusTarget'
import { nodeRulesPageKey } from './nodeRulesPageContext'
const props = defineProps<{ group: Group }>()
const { groups, filterName, configured } = inject(nodeRulesPageKey)!
const rows = computed(() => {
  const names = new Set(groups.value.map((g) => g.name))
  const extra = props.group.extra_tags ?? []
  return [
    {
      label: 'nav.filters',
      items: props.group.filter_ids.map(filterName),
      path: FOCUS_PAGES.nodeRules,
    },
    {
      label: 'nav.children',
      items: extra.filter((tag) => names.has(tag)),
      path: FOCUS_PAGES.nodeRules,
    },
    {
      label: 'nav.directMembers',
      items: extra.filter((tag) => !names.has(tag)),
      path: FOCUS_PAGES.outbounds,
    },
  ].filter((row) => row.items.length)
})
</script>
<template>
  <div
    v-for="row in rows"
    :key="row.label"
    class="flex flex-wrap items-center gap-1 text-xs"
  >
    <span class="text-text-secondary">{{ $t(row.label) }}</span>
    <template
      v-for="tag in row.items"
      :key="tag"
    >
      <span
        v-if="row.path === FOCUS_PAGES.outbounds && !configured?.has(tag)"
        class="wrap-anywhere"
      >
        {{ tag }}
      </span>
      <RouterLink
        v-else
        :to="focusLink(row.path, tag)"
        class="max-md:inline-flex max-md:min-h-10 max-md:items-center max-w-full rounded-control border border-border bg-bg-tertiary px-2 py-1 wrap-anywhere text-text-primary hover:text-primary focus-visible:outline-2"
      >
        {{ tag }}
      </RouterLink>
    </template>
  </div>
  <span
    v-if="!rows.length"
    class="text-xs text-text-secondary"
  >
    {{ $t('nodeRules.noFilters') }}
  </span>
</template>
