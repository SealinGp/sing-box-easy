<script setup lang="ts">
import { computed, inject } from 'vue'
import { nodeRulesPageKey } from './nodeRulesPageContext'
import { useEndpointActions } from '../../../shared/config/endpointActions'
import { useNodeRulesStore } from '../nodeRulesStore'
import { useOutboundsStore } from '../store'
const actions = useEndpointActions()
const { groupForm, addGroupTag, removeGroupTag, t, preview } = inject(nodeRulesPageKey)!
const store = useNodeRulesStore()
const outbounds = useOutboundsStore()
const options = computed(() => preview.value?.endpoint_refs ?? outbounds.endpoints)
function created(tag: string) {
  addGroupTag(tag)
  void store.runPreview()
}
function toggle(tag: string) {
  if (groupForm.extra_tags.includes(tag)) removeGroupTag(tag)
  else addGroupTag(tag)
}
</script>
<template>
  <div class="space-y-2">
    <div class="flex items-center justify-between gap-2">
      <span class="text-sm font-medium">{{ t('nav.endpoints') }}</span>
      <button
        v-if="actions?.admin.value"
        type="button"
        class="py-1 text-xs text-primary"
        @click="actions.create(created)"
      >
        + {{ t('ep.create') }}
      </button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="e in options"
        :key="e.tag"
        type="button"
        :aria-pressed="groupForm.extra_tags.includes(e.tag)"
        class="rounded-lg border border-border px-3 py-2 text-xs wrap-anywhere aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
        @click="toggle(e.tag)"
      >
        {{ groupForm.extra_tags.includes(e.tag) ? '✓ ' : '' }}{{ e.tag }} · {{ e.type }}
      </button>
    </div>
  </div>
</template>
