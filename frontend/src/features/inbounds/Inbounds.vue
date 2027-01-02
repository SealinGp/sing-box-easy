<script setup lang="ts">
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import { useEditorSaved } from '../../shared/ui/editor/editorContext'
import SplitEditor from '../../shared/ui/editor/SplitEditor.vue'
import { taggedRecords } from '../../shared/ui/editor/records'

import ModulePresets from '../../shared/config/forms/ModulePresets.vue'
import StatusIndicator from '../../shared/ui/StatusIndicator.vue'
import IconButton from '../../shared/ui/IconButton.vue'

import { ref, onMounted, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Inbound } from '../../shared/config/inbound'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import Badge from '../../shared/ui/Badge.vue'
import Table from '../../shared/ui/Table.vue'
import TagField from '../../shared/config/forms/TagField.vue'
import { tagIssue } from '../../shared/config/tagEdit'
import SchemaFieldsEditor from '../../shared/config/forms/SchemaFieldsEditor.vue'
import ShareInboundAction from './internal/ShareInboundAction.vue'
import QuickInbound from './internal/QuickInbound.vue'
import InboundShare from './internal/InboundShare.vue'
import { ShareIcon } from '@heroicons/vue/24/outline'
import InboundClientExport from './internal/InboundClientExport.vue'
import { PlusIcon } from '@heroicons/vue/24/outline'
import { inboundService } from './client'
import { useToast } from 'primevue/usetoast'
import {
  prepareInboundForEdit,
  prepareInboundForType,
  validateInboundRequiredFields,
} from './internal/inboundRequiredFields'
import {
  INBOUND_TYPE_NAMES,
  USER_FIELDS,
  resolveInboundFields,
  type InboundTypeName,
} from '../../schemas/inboundFields'
import { ContextPanel, Select } from '../../shared/ui/volt'

const loadPresetEditor = () => import('./internal/InboundPresets.vue')
import { useFocusTarget } from '../../shared/ui/useFocusTarget'
const inbounds = ref<Inbound[]>([])
const { isFocused } = useFocusTarget(() => inbounds.value.length > 0)
const selectedTags = ref<string[]>([])
const sharePanel = ref<InstanceType<typeof InboundShare>>()
async function shareCreated(tag: string) {
  if (!inbounds.value.some((node) => node.tag === tag)) await fetchInbounds()
  sharePanel.value?.open([tag])
}
const loading = ref(false)
const toast = useToast()
const { t, te } = useI18n()
const savedEditor = useEditorSaved()

const DEFAULT_TYPE: InboundTypeName = 'mixed'

function blankInbound(): Record<string, unknown> {
  return prepareInboundForType({ tag: '' }, DEFAULT_TYPE)
}

// Modal state
const saveError = ref('')
const showModal = ref(false)
const isEditMode = ref(false)
const editingTag = ref<string>('')
const currentInbound = ref<Record<string, unknown>>(blankInbound())

// Delete confirmation
const showDeleteConfirm = ref(false)
const deletingInbound = ref<Inbound | null>(null)

/**
 * Driven by the generated inventory rather than a hand-written list, which is
 * how "anytls" came to be registered on the backend since 1.12 while never
 * appearing in this dropdown. Labels stay opt-in: a type without an
 * `inbounds.types.*` entry shows its own name rather than a raw i18n path.
 */
const inboundTypes = computed(() =>
  INBOUND_TYPE_NAMES.map((value) => ({
    value,
    label: te(`inbounds.types.${value}`) ? t(`inbounds.types.${value}`) : value,
  })),
)

const getInboundTypeLabel = (type: string) => {
  return inboundTypes.value.find((it) => it.value === type)?.label || type
}

/**
 * Switching type prunes the previous type's fields before seeding the new
 * one's defaults. Carrying them over used to produce a payload with, say,
 * shadowsocks' `method` on a trojan inbound — which sing-box rejects, because
 * it decodes inbound options strictly.
 */
function changeType(next: unknown) {
  if (typeof next !== 'string') return
  currentInbound.value = prepareInboundForType(currentInbound.value, next as InboundTypeName)
}

/**
 * The form model is an open record because an inbound's fields depend on its
 * type, and the declared `Inbound` union cannot narrow on `type` (the
 * discriminant sits outside the union). This is the one place that shape is
 * read back as a type name, so the assertion lives here rather than at every
 * template use.
 */
const currentType = computed(() =>
  typeof currentInbound.value.type === 'string'
    ? (currentInbound.value.type as InboundTypeName)
    : undefined,
)

const getInboundBadgeVariant = (
  type: string,
): 'primary' | 'success' | 'warning' | 'info' | 'secondary' => {
  if (type === 'mixed' || type === 'http' || type === 'socks') return 'primary'
  if (type === 'tun') return 'success'
  return 'info'
}

const fetchInbounds = async () => {
  loading.value = true
  try {
    const { data } = await inboundService.getInbounds()
    inbounds.value = data.inbounds || []
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('inbounds.toast.fetchFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

const openAddModal = () => {
  isEditMode.value = false
  currentInbound.value = blankInbound()
  saveError.value = ''
  showModal.value = true
}

const openEditModal = (inbound: Inbound) => {
  isEditMode.value = true
  editingTag.value = inbound.tag
  // No defaults seeded on edit: writing one into a config that deliberately
  // omitted the key would change behaviour before the operator touched
  // anything, and show up in the diff as their change.
  currentInbound.value = prepareInboundForEdit(inbound as unknown as Record<string, unknown>)
  saveError.value = ''
  showModal.value = true
}

const closeModal = () => {
  showModal.value = false
  currentInbound.value = blankInbound()
}

const inboundTags = computed(() => inbounds.value.map((inbound) => inbound.tag))

const handleSave = async () => {
  const issue =
    validateInboundRequiredFields(currentInbound.value)?.key ||
    (isEditMode.value && tagIssue(currentInbound.value.tag, editingTag.value, inboundTags.value))
  saveError.value = issue ? t(issue) : ''
  if (issue) return

  loading.value = true
  try {
    if (isEditMode.value) {
      await inboundService.updateInbound(
        editingTag.value,
        currentInbound.value as unknown as Inbound,
      )
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('inbounds.toast.updatedOk'),
        life: 3000,
      })
    } else {
      await inboundService.addInbound(currentInbound.value as unknown as Inbound)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('inbounds.toast.addedOk'),
        life: 3000,
      })
    }
    savedEditor(t('nav.inbounds'))
    closeModal()
    await fetchInbounds()
  } catch (err: any) {
    saveError.value = err.message || t('inbounds.toast.saveFailed')
  } finally {
    loading.value = false
  }
}

const openDeleteConfirm = (inbound: Inbound) => {
  deletingInbound.value = inbound
  showDeleteConfirm.value = true
}

const closeDeleteConfirm = () => {
  showDeleteConfirm.value = false
  deletingInbound.value = null
}

const handleDelete = async () => {
  if (!deletingInbound.value) return

  loading.value = true

  try {
    await inboundService.deleteInbound(deletingInbound.value.tag)
    toast.add({
      severity: 'success',
      summary: t('common.success'),
      detail: t('inbounds.toast.deletedOk'),
      life: 3000,
    })
    closeDeleteConfirm()
    await fetchInbounds()
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('inbounds.toast.deleteFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

// Credential generation moved to utils/credentials.ts and is reached through
// the users editor, so it now works for every type that takes credentials
// rather than only the shadowsocks and vmess blocks that used to be hardcoded
// here. Type changes are handled by changeType(), which prunes before seeding.

watch(showDeleteConfirm, (newValue) => {
  if (!newValue) {
    setTimeout(() => {
      deletingInbound.value = null
    }, 300)
  }
})

onMounted(fetchInbounds)
const editorItems = computed(() => taggedRecords(inbounds.value, openEditModal))
const phone = usePhoneLayout()
</script>

<template>
  <div class="page-shell">
    <div class="flex flex-wrap justify-end items-center gap-2 mb-2">
      <slot
        name="deployment"
        :refresh="fetchInbounds"
      />
      <QuickInbound
        @created="fetchInbounds"
        @share="shareCreated"
      />
      <Button
        variant="secondary"
        :disabled="!inbounds.length"
        @click="sharePanel?.open(selectedTags)"
      >
        <ShareIcon class="size-4" />
        {{ t('nodeShare.title') }}
      </Button>
      <ModulePresets
        :load-editor="loadPresetEditor"
        kind="inbounds"
        @applied="fetchInbounds"
      />
      <Button
        @click="openAddModal"
        variant="primary"
      >
        <PlusIcon class="h-5 w-5 mr-2" />
        {{ $t('inbounds.add') }}
      </Button>
    </div>

    <div class="mobile-config-records table-surface">
      <Table
        v-model:selected-keys="selectedTags"
        :force-cards="phone"
        :scroll="!phone"
        :loading="loading && inbounds.length === 0"
        :empty="inbounds.length === 0"
      >
        <template #extraSelectionActions>
          <ShareInboundAction
            dock
            @click="sharePanel?.open(selectedTags)"
          />
        </template>
        <template #empty>
          <p class="text-gray-500 dark:text-gray-500 mb-3">{{ $t('inbounds.empty') }}</p>
          <Button
            @click="openAddModal"
            variant="primary"
            size="sm"
          >
            <PlusIcon class="h-4 w-4 mr-1.5" />
            {{ $t('inbounds.addFirst') }}
          </Button>
        </template>

        <template #head>
          <th>{{ $t('inbounds.table.tag') }}</th>
          <th>{{ $t('inbounds.table.type') }}</th>
          <th>{{ $t('inbounds.table.listenAddress') }}</th>
          <th>{{ $t('inbounds.table.port') }}</th>
          <th>{{ $t('inbounds.table.sniff') }}</th>
          <th class="col-actions">{{ $t('inbounds.table.actions') }}</th>
        </template>

        <tr
          v-for="inbound in inbounds"
          :key="inbound.tag"
          :class="{ 'focus-target': isFocused(inbound.tag) }"
        >
          <td class="record-title font-medium text-gray-900 dark:text-gray-100">
            {{ inbound.tag }}
          </td>
          <td>
            <Badge :variant="getInboundBadgeVariant(inbound.type)">
              {{ getInboundTypeLabel(inbound.type) }}
            </Badge>
          </td>
          <td class="text-gray-900 dark:text-gray-100">{{ (inbound as any).listen || '-' }}</td>
          <td class="text-gray-900 dark:text-gray-100">
            {{ (inbound as any).listen_port || '-' }}
          </td>
          <td>
            <StatusIndicator
              v-if="(inbound as any).sniff"
              variant="success"
            >
              {{ $t('inbounds.sniff.enabled') }}
            </StatusIndicator>
            <StatusIndicator
              v-else
              variant="secondary"
            >
              {{ $t('inbounds.sniff.disabled') }}
            </StatusIndicator>
          </td>
          <td class="col-actions font-medium">
            <div class="flex items-center justify-end gap-1">
              <ShareInboundAction @click="sharePanel?.open([inbound.tag])" />
              <InboundClientExport :inbound="inbound" />
              <IconButton
                action="edit"
                @click="openEditModal(inbound)"
              />
              <IconButton
                action="delete"
                @click="openDeleteConfirm(inbound)"
              />
            </div>
          </td>
        </tr>
      </Table>
    </div>

    <InboundShare
      ref="sharePanel"
      :inbounds="inbounds"
    />
    <!-- Add/Edit Modal -->
    <SplitEditor
      :visible="showModal"
      v-model:draft="currentInbound"
      :items="editorItems"
      :active-id="isEditMode ? editingTag : undefined"
      :create="openAddModal"
      :error="saveError"
      @reset="saveError = ''"
      :busy="loading"
      @update:visible="closeModal"
      :header="isEditMode ? $t('inbounds.modal.edit') : $t('inbounds.modal.add')"
    >
      <div class="space-y-3">
        <TagField
          v-if="isEditMode"
          v-model="currentInbound.tag as string"
          :original="editingTag"
          :taken="inboundTags"
        />
        <div
          v-else
          class="grid gap-3 @lg/editor:grid-cols-2"
        >
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('inbounds.form.tag') }}
            </label>
            <Input
              v-model="(currentInbound as any).tag"
              :placeholder="$t('inbounds.form.tagPlaceholder')"
            />
            <p class="mt-1 text-xs text-gray-500">{{ $t('inbounds.form.tagHelp') }}</p>
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('inbounds.form.type') }}
            </label>

            <Select
              class="w-full"
              :modelValue="currentInbound.type"
              :options="inboundTypes"
              optionLabel="label"
              optionValue="value"
              filter
              :filterPlaceholder="$t('common.search')"
              :emptyFilterMessage="$t('common.noMatch')"
              :placeholder="$t('inbounds.form.typePlaceholder')"
              @update:modelValue="changeType"
            />
          </div>
        </div>
        <SchemaFieldsEditor
          layout="inbound"
          v-if="currentType"
          :key="currentType"
          v-model="currentInbound"
          :fields="resolveInboundFields(currentType)"
          :user-fields="USER_FIELDS[currentType]"
        />
      </div>

      <template #footer="{ blocked: editorBlocked }">
        <Button
          @click="closeModal"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <Button
          @click="handleSave"
          variant="primary"
          :disabled="editorBlocked || loading"
        >
          {{ isEditMode ? $t('common.update') : $t('common.add') }}
        </Button>
      </template>
    </SplitEditor>

    <!-- Delete Confirmation Modal -->
    <ContextPanel
      :visible="showDeleteConfirm"
      @update:visible="
        (v: boolean) => {
          if (!v) closeDeleteConfirm()
        }
      "
      :header="$t('inbounds.del.title')"
      modal
      class="w-full max-w-md"
    >
      <p class="text-gray-700 dark:text-gray-300">
        {{ $t('inbounds.del.confirm', { tag: deletingInbound?.tag }) }}
      </p>

      <template #footer>
        <Button
          @click="closeDeleteConfirm"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <IconButton
          action="delete"
          @click="handleDelete"
          :disabled="loading"
        />
      </template>
    </ContextPanel>
  </div>
</template>
