<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { nodeRulesPageKey } from './nodeRulesPageContext'
import { blockedGroups } from './groupChoices'
import { useNodeRulesStore } from '../nodeRulesStore'
import Button from '../../../shared/ui/Button.vue'
import Input from '../../../shared/ui/Input.vue'

const {
  t,
  groups,
  filters,
  groupForm,
  editingGroupId,
  addGroupTag,
  removeGroupTag,
  savingEditor,
  notice,
} = inject(nodeRulesPageKey)!
const store = useNodeRulesStore()
const blocked = computed(() =>
  blockedGroups(
    groups.value,
    groups.value.find((g) => g.id === editingGroupId.value)?.name ?? '',
    groupForm.name,
  ),
)
const creating = ref(false)
const name = ref('')
const filterIds = ref<string[]>([])
function toggle(tag: string) {
  if (groupForm.extra_tags.includes(tag)) removeGroupTag(tag)
  else if (!blocked.value.has(tag)) addGroupTag(tag)
}
function cancel() {
  creating.value = false
  name.value = ''
  filterIds.value = []
  notice.value = ''
}
async function create() {
  if (savingEditor.value || !name.value.trim()) return
  savingEditor.value = true
  try {
    const tag = name.value.trim()
    await store.createGroup({
      name: tag,
      priority: (groups.value.length + 1) * 10,
      filter_ids: filterIds.value,
      extra_tags: [],
    })
    addGroupTag(tag)
    cancel()
  } catch (e) {
    notice.value = e instanceof Error ? e.message : String(e)
  } finally {
    savingEditor.value = false
  }
}
</script>
<template>
  <section class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-xs font-semibold text-text-secondary">{{ t('nodeRules.groups') }}</h3>
      <Button
        v-if="!creating"
        size="sm"
        variant="secondary"
        @click="creating = true"
      >
        {{ t('nodeRules.addGroup') }}
      </Button>
    </div>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="g in groups.filter((item) => item.id !== editingGroupId)"
        :key="g.id"
        type="button"
        :disabled="blocked.has(g.name) && !groupForm.extra_tags.includes(g.name)"
        :title="blocked.has(g.name) ? t('nodeRules.groupCycle') : undefined"
        :aria-pressed="groupForm.extra_tags.includes(g.name)"
        class="min-h-9 max-md:min-h-11 cursor-pointer rounded-control border border-border px-3 py-1.5 text-sm font-semibold break-all focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:bg-primary-600 aria-pressed:text-white"
        @click="toggle(g.name)"
      >
        {{ g.name }}
      </button>
    </div>
    <div
      v-if="creating"
      class="space-y-3 rounded-control border border-border p-3"
    >
      <Input
        v-model="name"
        :label="t('nodeRules.groupName')"
      />
      <div class="flex flex-wrap gap-2">
        <label
          v-for="filter in filters"
          :key="filter.id"
          class="flex items-center gap-1 text-sm"
        >
          <input
            v-model="filterIds"
            type="checkbox"
            :value="filter.id"
          />
          {{ filter.name }}
        </label>
      </div>
      <div class="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          @click="cancel"
        >
          {{ t('nodeRules.cancel') }}
        </Button>
        <Button
          size="sm"
          variant="primary"
          :disabled="!name.trim() || blocked.has(name.trim()) || !filterIds.length || savingEditor"
          @click="create"
        >
          {{ t('nodeRules.addGroup') }}
        </Button>
      </div>
    </div>
  </section>
</template>
