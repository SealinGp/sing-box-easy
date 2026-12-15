<script setup lang="ts">
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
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
  ruleSets: RuleSet[]
  loading: boolean
  isFocused: (tag: string) => boolean
  references: Record<string, { loading: boolean; cascade: boolean; details: string }>
}>()
defineEmits<{
  edit: [ruleSet: RuleSet]
  editFile: [tag: string]
  delete: [tag: string]
  references: [tag: string]
}>()
const { t } = useI18n()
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
    typeof set.http_client === 'string' ? set.http_client : set.http_client?.detour,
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
  () =>
    new Set(
      props.ruleSets
        .filter((set) => set.type === 'remote' && typeof set.tag === 'string')
        .map((set) => set.tag),
    ),
)
const isSelectable = (tag: string) => remote.value.has(tag)
const columns = computed(() => [
  { key: 'tag', label: t('route.ruleSets.fields.tag'), class: 'w-56' },
  { key: 'policy', label: t('managed.ux.policy'), class: 'w-52' },
  { key: 'type', label: t('route.ruleSets.fields.type'), class: 'w-24' },
  { key: 'format', label: t('route.ruleSets.fields.format'), class: 'w-24' },
  { key: 'url', label: t('localRules.location'), class: 'w-64' },
  { key: 'detour', label: t('downloads.client'), class: 'w-40' },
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
      :key="JSON.stringify(ruleSet.tag)"
      :class="{ 'focus-target': isFocused(ruleSet.tag) }"
    >
      <td>{{ Array.isArray(ruleSet.tag) ? ruleSet.tag.join(', ') : ruleSet.tag }}</td>
      <td>
        <slot
          v-if="typeof ruleSet.tag === 'string'"
          name="policy"
          :tag="ruleSet.tag"
        />
        <span v-else>—</span>
      </td>
      <td>{{ ruleSet.type }}</td>
      <td>{{ ruleSet.format || '—' }}</td>
      <td>
        <button
          v-if="
            typeof ruleSet.tag === 'string' &&
            ruleSet.type === 'local' &&
            (ruleSet.format === 'source' || (!ruleSet.format && ruleSet.path?.endsWith('.json')))
          "
          type="button"
          class="max-w-full truncate text-primary-600 underline underline-offset-2"
          :aria-label="t('localRules.edit') + ' · ' + ruleSet.tag"
          :title="t('localRules.edit')"
          @click="$emit('editFile', ruleSet.tag)"
        >
          {{ ruleSet.path || t('localRules.edit') }}
        </button>
        <template v-else>{{ ruleSet.path || ruleSet.url || '—' }}</template>
      </td>
      <td>
        <ProxyLink
          v-if="ruleSet.download_detour"
          :tag="ruleSet.download_detour"
        />
        <span v-else-if="typeof ruleSet.http_client === 'string'">{{ ruleSet.http_client }}</span>
        <span v-else-if="ruleSet.http_client">
          {{
            ruleSet.http_client.detour || ruleSet.http_client.engine || t('downloads.mode.default')
          }}
        </span>
        <template v-else>—</template>
      </td>
      <td>{{ ruleSet.update_interval || '—' }}</td>
      <td class="col-actions">
        <RouterLink
          v-if="typeof ruleSet.tag !== 'string'"
          :to="ruleSet.download_detour ? '/dashboard/config/compatibility' : '/dashboard/config'"
          class="text-sm text-primary hover:underline"
        >
          {{ t(ruleSet.download_detour ? 'downloads.migration' : 'downloads.editJson') }}
        </RouterLink>
        <div
          v-else
          class="flex items-center justify-end gap-1"
          :inert="busy"
        >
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
</template>
