<script setup lang="ts">
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import SplitEditor from '../../shared/ui/editor/SplitEditor.vue'
import { taggedRecords } from '../../shared/ui/editor/records'

import ProxyLink from '../../shared/ui/ProxyLink.vue'
import ListSearch from '../../shared/ui/ListSearch.vue'
import { useListSearch } from '../../shared/ui/useListSearch'
import { computed, ref, watch } from 'vue'
import JsonPasteInput from '../../shared/ui/editor/JsonPasteInput.vue'
import { parseOutboundJson } from './internal/outboundJson'
import IconButton from '../../shared/ui/IconButton.vue'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import Badge from '../../shared/ui/Badge.vue'
import Alert from '../../shared/ui/Alert.vue'
import Table from '../../shared/ui/Table.vue'
import TagField from '../../shared/config/forms/TagField.vue'
import SchemaFieldsEditor from '../../shared/config/forms/SchemaFieldsEditor.vue'
import { Select, ContextPanel } from '../../shared/ui/volt'
import { PlusIcon, ArrowDownTrayIcon } from '@heroicons/vue/24/outline'
import { resolveOutboundFields } from '../../schemas/outboundFields'
import { FOCUS_PAGES, focusLink } from '../../shared/focusTarget'
import { useOutboundLinks } from './internal/useOutboundLinks'
import OutboundSourceFilter from './internal/OutboundSourceFilter.vue'
import { sourceMatches } from './internal/outboundSources'
import { useOutboundsPage } from './internal/useOutboundsPage'
import OutboundImportPanel from './internal/OutboundImportPanel.vue'
const {
  saveError,
  localLoading,
  showModal,
  isEditMode,
  editingTag,
  currentOutbound,
  currentType,
  managedWarning,
  takenTags,
  tagLocked,
  currentTypeWarning,
  showDeleteConfirm,
  deletingOutbound,
  deletingOutboundIndex,
  selectedOutbounds,
  toggleOutboundSelection,
  toggleSelectAllOutbounds,
  handleBatchDelete,
  outboundTypes,
  getOutboundTypeLabel,
  getOutboundBadgeVariant,
  openAddModal,
  openEditModal,
  closeModal,
  handleSave,
  closeDeleteConfirm,
  handleDelete,
  changeType,
  outbounds,
  loading,
} = useOutboundsPage()
const props = defineProps<{
  subscriptions: Readonly<Record<string, string>>
  subscriptionId: (tag: string) => string
  subscriptionName: (tag: string) => string | undefined
  nodeLabel: (tag: string) => string
}>()
const { query, results: searched } = useListSearch(
  () => outbounds.value,
  (node) => [
    node.tag,
    node.type,
    getOutboundTypeLabel(node.type),
    'server' in node ? node.server : '',
    'server_port' in node ? node.server_port : '',
    props.subscriptionName(node.tag),
  ],
)
const { source, classify, isFocused, change } = useOutboundLinks(
  props.subscriptionId,
  query,
  showModal,
  openAddModal,
)
const results = computed(() =>
  searched.value.filter(({ item }) => sourceMatches(classify(item.tag), source.value)),
)
watch([query, source], () => selectedOutbounds.value.clear(), { flush: 'sync' })
const allSelected = computed(
  () =>
    results.value.length > 0 &&
    results.value.every(({ item }) => selectedOutbounds.value.has(item.tag)),
)
const importPanel = ref<InstanceType<typeof OutboundImportPanel>>()
const jsonInvalid = ref(false)
watch([showModal, isEditMode, editingTag], () => {
  jsonInvalid.value = false
})
const editorItems = computed(() => taggedRecords(outbounds.value, openEditModal, props.nodeLabel))
function resetEditor() {
  jsonInvalid.value = false
  saveError.value = ''
}
const phone = usePhoneLayout()
</script>

<template>
  <div>
    <div
      class="mb-2 flex flex-wrap items-center justify-between gap-2 md:mb-4 md:items-end md:gap-4"
    >
      <div>
        <h1 class="max-md:sr-only text-2xl font-semibold text-text-primary">
          {{ $t('outbounds.tabs.list') }}
        </h1>
        <p class="text-xs text-text-secondary md:mt-1">
          {{ $t('outbounds.count', results.length) }}
        </p>
      </div>
      <div class="flex min-h-9 min-w-0 flex-wrap items-center justify-end gap-2">
        <span
          v-if="selectedOutbounds.size > 0"
          class="text-xs text-text-secondary"
        >
          {{ $t('outbounds.importModal.selected', { count: selectedOutbounds.size }) }}
        </span>
        <IconButton
          action="delete"
          v-if="selectedOutbounds.size > 0"
          :label="$t('outbounds.deleteSelected', { count: selectedOutbounds.size })"
          @click="handleBatchDelete"
        />
        <Button
          v-if="selectedOutbounds.size > 0"
          variant="ghost"
          class="sm:hidden"
          @click="selectedOutbounds.clear()"
        >
          {{ $t('common.cancel') }}
        </Button>
        <div
          :class="selectedOutbounds.size > 0 ? 'hidden sm:flex' : 'flex'"
          class="items-center gap-2"
        >
          <Button
            @click="importPanel?.open()"
            variant="secondary"
          >
            <ArrowDownTrayIcon class="h-5 w-5" />
            {{ $t('outbounds.import') }}
          </Button>
          <Button
            @click="openAddModal"
            variant="primary"
          >
            <PlusIcon class="h-5 w-5" />
            {{ $t('outbounds.add') }}
          </Button>
        </div>
      </div>
    </div>

    <div class="outbound-filters flex flex-wrap items-start gap-x-2 max-md:gap-y-2 max-md:mb-2">
      <OutboundSourceFilter
        :source="source"
        :subscriptions="subscriptions"
        :subscription-id="subscriptionId"
        @change="change"
      />
      <ListSearch
        v-model="query"
        class="max-md:h-11 max-md:mb-0"
        :label="$t('managed.search.outbounds')"
      />
    </div>
    <div class="mobile-config-records outbound-records table-surface">
      <!--
        The select-all checkbox means this header needs markup, not just
        labels, so it uses #head rather than the `columns` prop.
      -->
      <Table
        :force-cards="phone"
        :scroll="!phone"
        table-class="table-fixed min-w-5xl"
        :loading="loading && outbounds.length === 0"
        :empty="!results.length"
      >
        <template #empty>
          <p class="mb-3">
            {{ $t(query.trim() || source ? 'common.noMatch' : 'outbounds.empty') }}
          </p>
          <Button
            v-if="!query.trim() && !source"
            @click="openAddModal"
            variant="primary"
            size="sm"
          >
            <PlusIcon class="h-4 w-4 mr-1.5" />
            {{ $t('outbounds.addFirst') }}
          </Button>
        </template>

        <template #head>
          <th class="col-select">
            <label class="table-checkbox">
              <input
                type="checkbox"
                :checked="allSelected"
                :indeterminate="selectedOutbounds.size > 0 && !allSelected"
                :aria-label="$t('outbounds.selectAll')"
                class="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
                @change="toggleSelectAllOutbounds(results.map(({ item }) => item.tag))"
              />
            </label>
          </th>
          <th class="w-16">#</th>
          <th>{{ $t('outbounds.table.tag') }}</th>
          <th class="w-48">{{ $t('outbounds.table.subscription') }}</th>
          <th class="w-36">{{ $t('outbounds.table.type') }}</th>
          <th class="w-52">{{ $t('outbounds.table.server') }}</th>
          <th class="w-20">{{ $t('outbounds.table.port') }}</th>
          <th class="col-actions w-28">{{ $t('outbounds.table.actions') }}</th>
        </template>

        <tr
          v-for="{ item: outbound, index: i } in results"
          :key="outbound.tag"
          :class="{ 'focus-target': isFocused(outbound.tag) }"
          :data-selected="selectedOutbounds.has(outbound.tag)"
        >
          <td class="col-select">
            <label class="table-checkbox">
              <input
                type="checkbox"
                :checked="selectedOutbounds.has(outbound.tag)"
                :aria-label="$t('outbounds.selectOutbound', { tag: outbound.tag })"
                class="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
                @change="toggleOutboundSelection(outbound.tag)"
              />
            </label>
          </td>
          <td class="record-position font-medium text-gray-900 dark:text-gray-100">{{ i + 1 }}</td>
          <td class="record-title font-medium text-gray-900 dark:text-gray-100">
            <span
              class="block truncate max-md:whitespace-normal max-md:wrap-anywhere"
              :title="outbound.tag"
            >
              <ProxyLink :tag="outbound.tag">{{ nodeLabel(outbound.tag) || i }}</ProxyLink>
            </span>
          </td>
          <td
            class="record-source"
            data-cell-tooltip="false"
          >
            <RouterLink
              v-if="classify(outbound.tag) === 'rules'"
              :to="focusLink(FOCUS_PAGES.nodeRules, outbound.tag)"
              class="text-primary hover:underline focus-visible:outline-2"
            >
              {{ $t('nav.nodeRules') }}
            </RouterLink>
            <span
              v-else-if="classify(outbound.tag) === 'local'"
              class="text-text-secondary"
            >
              {{ $t('nav.localSource') }}
            </span>
            <slot
              v-else
              name="source"
              :tag="outbound.tag"
            />
          </td>
          <td class="record-type">
            <Badge :variant="getOutboundBadgeVariant(outbound.type)">
              {{ getOutboundTypeLabel(outbound.type) }}
            </Badge>
          </td>
          <td
            class="record-server text-gray-900 dark:text-gray-100"
            :class="{ 'record-empty': !(outbound as any).server }"
          >
            <span
              class="block truncate"
              :title="(outbound as any).server"
            >
              {{ (outbound as any).server || '-' }}
            </span>
          </td>
          <td
            class="record-port text-gray-900 dark:text-gray-100"
            :class="{ 'record-empty': !(outbound as any).server_port }"
          >
            {{ (outbound as any).server_port || '-' }}
          </td>
          <td class="col-actions font-medium">
            <div class="flex items-center justify-end gap-1">
              <IconButton
                action="edit"
                @click="openEditModal(outbound)"
                :label="`${$t('common.edit')} ${outbound.tag}`"
              />
              <IconButton
                action="delete"
                @click="
                  () => {
                    deletingOutbound = outbound
                    deletingOutboundIndex = i
                    showDeleteConfirm = true
                  }
                "
                :label="`${$t('common.delete')} ${outbound.tag}`"
              />
            </div>
          </td>
        </tr>
      </Table>
    </div>

    <!-- Add/Edit Modal -->
    <SplitEditor
      :visible="showModal"
      v-model:draft="currentOutbound"
      :items="editorItems"
      :active-id="isEditMode ? editingTag : undefined"
      :create="openAddModal"
      :busy="localLoading"
      @update:visible="closeModal"
      :invalid="jsonInvalid"
      @reset="resetEditor"
      :error="saveError"
      :header="isEditMode ? $t('outbounds.modal.edit') : $t('outbounds.modal.add')"
    >
      <fieldset
        :disabled="localLoading"
        :inert="localLoading"
        class="min-w-0 space-y-3"
      >
        <JsonPasteInput
          :parse="parseOutboundJson"
          locale-key="outboundJson"
          v-if="!isEditMode && showModal"
          @parsed="(node) => (currentOutbound = node)"
          @invalid="(value) => (jsonInvalid = value)"
        />
        <Alert
          v-if="managedWarning"
          type="warning"
          :title="$t('outbounds.form.managedByRulesTitle')"
        >
          {{ managedWarning }}
          <!-- The tag of a managed outbound is its Filter's or Group's name,
               so the link can land on the exact card to edit. -->
          <RouterLink
            :to="focusLink(FOCUS_PAGES.nodeRules, editingTag)"
            class="mt-1 block font-medium underline underline-offset-2 hover:no-underline"
          >
            {{ $t('outbounds.form.openNodeRule', { name: editingTag }) }}
          </RouterLink>
        </Alert>

        <TagField
          v-if="isEditMode"
          v-model="currentOutbound.tag as string"
          :original="editingTag"
          :taken="takenTags"
          :locked="tagLocked"
        />
        <div
          v-else
          class="grid gap-3 @lg/editor:grid-cols-2"
        >
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('outbounds.form.tag') }}
            </label>
            <Input
              v-model="currentOutbound.tag as string"
              :placeholder="$t('outbounds.form.tagPlaceholder')"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('outbounds.form.type') }}
            </label>
            <Select
              class="w-full"
              :modelValue="currentOutbound.type"
              :options="outboundTypes"
              optionLabel="label"
              optionValue="value"
              filter
              :filterPlaceholder="$t('common.search')"
              :emptyFilterMessage="$t('common.noMatch')"
              :placeholder="$t('outbounds.form.typePlaceholder')"
              @update:modelValue="changeType"
            />
            <p
              v-if="currentTypeWarning"
              class="mt-1 text-xs text-amber-600 dark:text-amber-400"
            >
              {{ currentTypeWarning }}
            </p>
          </div>
        </div>
        <p
          v-if="isEditMode && currentTypeWarning"
          role="alert"
          class="text-sm text-warning"
        >
          {{ currentTypeWarning }}
        </p>
        <SchemaFieldsEditor
          layout="outbound"
          v-if="currentType"
          :key="currentType"
          v-model="currentOutbound"
          :fields="resolveOutboundFields(currentType)"
          :empty-hint="$t('outbounds.form.noOptionsHint')"
        />
      </fieldset>

      <template #footer="{ blocked: editorBlocked }">
        <Button
          @click="closeModal"
          :disabled="localLoading"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <Button
          @click="!jsonInvalid && handleSave()"
          variant="primary"
          :disabled="editorBlocked || localLoading || jsonInvalid"
          :loading="localLoading"
        >
          {{ isEditMode ? $t('common.update') : $t('common.add') }}
        </Button>
      </template>
    </SplitEditor>

    <OutboundImportPanel ref="importPanel" />

    <!-- Delete Confirmation Modal -->
    <ContextPanel
      :visible="showDeleteConfirm"
      :closable="!localLoading"
      :dismissable="!localLoading"
      :close-on-escape="!localLoading"
      @update:visible="
        (v: boolean) => {
          if (!v && !localLoading) closeDeleteConfirm()
        }
      "
      :header="$t('outbounds.del.title')"
      modal
      class="w-full max-w-md"
    >
      <p class="text-gray-700 dark:text-gray-300">
        {{ $t('outbounds.del.confirm', { tag: deletingOutbound?.tag }) }}
      </p>

      <template #footer>
        <Button
          @click="closeDeleteConfirm"
          :disabled="localLoading"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <IconButton
          action="delete"
          @click="handleDelete"
          :disabled="localLoading"
        />
      </template>
    </ContextPanel>
  </div>
</template>
