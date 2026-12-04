<script setup lang="ts">
import RuleSetRename from '../rulesets/RuleSetRename.vue'
import Button from '../../../shared/ui/Button.vue'
import ListSearch from '../../../shared/ui/ListSearch.vue'
import { useListSearch } from '../../../shared/ui/useListSearch'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Table from '../../../shared/ui/Table.vue'
import IconButton from '../../../shared/ui/IconButton.vue'
import PopConfirm from '../../../shared/ui/PopConfirm.vue'
import RuleSetRefreshAction from './RuleSetRefreshAction.vue'
import type { RuleSet } from '../../../shared/config/routeConfig'

const props = defineProps<{
  rename: (tag: string, replacement: string) => Promise<void>
  ruleSets: RuleSet[]
  loading: boolean
  isFocused: (tag: string) => boolean
  references: Record<string, { loading: boolean; cascade: boolean; details: string }>
}>()
defineEmits<{ edit: [ruleSet: RuleSet]; delete: [tag: string]; references: [tag: string] }>()
const { t } = useI18n()
const renaming = ref('')
const selectedKeys = ref<string[]>([])
const { query, results } = useListSearch(
  () => props.ruleSets,
  (set) => [
    set.tag,
    set.type,
    set.format,
    set.path,
    set.url,
    set.download_detour,
    set.update_interval,
  ],
)
watch(
  query,
  () => {
    selectedKeys.value = []
  },
  { flush: 'sync' },
)
const busy = ref(false)
const remote = computed(
  () => new Set(props.ruleSets.filter((set) => set.type === 'remote').map((set) => set.tag)),
)
const isSelectable = (tag: string) => remote.value.has(tag)
const columns = computed(() => [
  { key: 'tag', label: t('route.ruleSets.fields.tag'), class: 'w-56' },
  { key: 'type', label: t('route.ruleSets.fields.type'), class: 'w-24' },
  { key: 'format', label: t('route.ruleSets.fields.format'), class: 'w-24' },
  { key: 'url', label: t('localRules.location'), class: 'w-64' },
  { key: 'detour', label: t('route.ruleSets.fields.downloadDetour'), class: 'w-40' },
  { key: 'interval', label: t('route.ruleSets.fields.updateInterval'), class: 'w-28' },
  { key: 'actions', label: t('common.actions'), class: 'col-actions w-36', minWidth: 144 },
])
</script>

<template>
  <ListSearch
    v-model="query"
    :label="$t('managed.search.sets')"
  />
  <Table
    v-model:selected-keys="selectedKeys"
    :columns="columns"
    :loading="loading"
    :empty="!results.length"
    :is-row-selectable="isSelectable"
    :selection-disabled="busy"
    column-storage-key="route-rule-sets"
    class="table-surface"
  >
    <template #empty>{{ t(query.trim() ? 'common.noMatch' : 'route.ruleSets.empty') }}</template>
    <template #selectionActions="{ selectedKeys: selected }">
      <RuleSetRefreshAction
        :tags="selected"
        @busy="busy = $event"
      />
    </template>
    <tr
      v-for="{ item: ruleSet } in results"
      :key="ruleSet.tag"
      :class="{ 'focus-target': isFocused(ruleSet.tag) }"
    >
      <td>{{ ruleSet.tag }}</td>
      <td>{{ ruleSet.type }}</td>
      <td>{{ ruleSet.format || '—' }}</td>
      <td>{{ ruleSet.path || ruleSet.url || '—' }}</td>
      <td>{{ ruleSet.download_detour || '—' }}</td>
      <td>{{ ruleSet.update_interval || '—' }}</td>
      <td class="col-actions">
        <div
          class="flex items-center justify-end gap-1"
          :inert="busy"
        >
          <Button
            variant="ghost"
            size="sm"
            :aria-label="t('managed.renameSet') + ' ' + ruleSet.tag"
            @click="renaming = ruleSet.tag"
          >
            {{ t('managed.renameSet') }}
          </Button>
          <RuleSetRefreshAction
            v-if="ruleSet.type === 'remote'"
            :tag="ruleSet.tag"
            @busy="busy = $event"
          />
          <IconButton
            action="edit"
            @click="$emit('edit', ruleSet)"
          />
          <PopConfirm
            :message="t('route.ruleSets.confirm.delete')"
            :target="ruleSet.tag"
            :details="references[ruleSet.tag]?.details"
            :loading="references[ruleSet.tag]?.loading ?? false"
            :loading-label="t('route.ruleSets.cascade.checking')"
            :confirm-label="
              references[ruleSet.tag]?.cascade
                ? t('route.ruleSets.cascade.confirm')
                : t('common.delete')
            "
            tone="danger"
            align="right"
            @open="$emit('references', ruleSet.tag)"
            @confirm="$emit('delete', ruleSet.tag)"
          />
        </div>
      </td>
    </tr>
  </Table>
  <RuleSetRename
    :rename="rename"
    v-if="renaming"
    :tag="renaming"
    :sets="ruleSets"
    @close="renaming = ''"
  />
</template>
