<script setup lang="ts">
import SplitEditor from '../../shared/ui/editor/SplitEditor.vue'
import { taggedRecords } from '../../shared/ui/editor/records'

import RemoteClientEditor from './internal/RemoteClientEditor.vue'
import ProxyLink from '../../shared/ui/ProxyLink.vue'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import { computed, ref, useId, watch } from 'vue'
import LocalRuleFileEditor from './rulesets/LocalRuleFileEditor.vue'
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import ModulePresets from '../../shared/config/forms/ModulePresets.vue'
import RuleSetCollection from './internal/RuleSetCollection.vue'
import Card from '../../shared/ui/Card.vue'
import Input from '../../shared/ui/Input.vue'
import { Select } from '../../shared/ui/volt'
import Button from '../../shared/ui/Button.vue'
import { FILTER_THRESHOLD } from '../../shared/ui/selectFilter'
import { projectRuleSet, trackRuleSet, type RuleSetSession } from './internal/ruleSetSession'
import { useRuleSetEditor } from './internal/useRuleSetEditor'
import type { RuleSet } from '../../shared/config/routeConfig'

const props = defineProps<{ rename: (before: RuleSet, after: RuleSet) => Promise<void> }>()
const emit = defineEmits<{ created: [tag: string]; ready: [] }>()
const formId = useId()
const loadPresetEditor = () => import('./internal/RuleSetPresets.vue')
const {
  t,
  routeStore,
  ruleSets,
  loading,
  showAddRuleSetDialog,
  editingRuleSet,
  saving,
  tagError,
  localEditor,
  localSavedMessage,
  refreshFailed,
  refreshAfterSave,
  currentRuleSetPath,
  localSaved,
  typeOptions,
  currentRuleSetTag,
  currentRuleSetType,
  currentRuleSetUrl,
  modern,
  waitingForProfile,
  clientBlocked,
  clientBusy,
  saveError,
  blocked,
  currentDraft,
  currentRuleSetDownloadDetour,
  detourOptions,
  detourWarning,
  currentRuleSetUpdateInterval,
  dialogVisible,
  startEditRuleSet,
  handleAddRuleSet,
  handleUpdateRuleSet,
  referenceInfo,
  loadRuleSetReferences,
  handleDeleteRuleSet,
  isFocused,
} = useRuleSetEditor(props.rename, (tag) => emit('created', tag))
watch(
  [useWorkspaceActive(), loading],
  ([active, pending]) => {
    if (active && !pending) emit('ready')
  },
  { flush: 'post' },
)
const client = ref<RuleSetSession['client']>({})
watch(
  [dialogVisible, () => editingRuleSet.value?.original.tag],
  () => {
    client.value = {}
  },
  { flush: 'sync' },
)
const session = computed<RuleSetSession>({
  get: () => ({ rule: currentDraft.value, client: client.value }),
  set(value) {
    currentDraft.value = value.rule
    client.value = value.client
  },
})
function track(value: RuleSetSession) {
  return trackRuleSet(value, client.value.initial)
}
function project(value: RuleSetSession) {
  return projectRuleSet(value, editingRuleSet.value?.original, client.value.initial)
}
// Legacy sets with a non-string tag can only be edited through raw configuration.
const editorItems = computed(() =>
  taggedRecords(
    ruleSets.value.filter((set) => typeof set.tag === 'string'),
    startEditRuleSet,
  ),
)
function addNew() {
  dialogVisible.value = false
  showAddRuleSetDialog.value = true
}
</script>

<template>
  <div class="space-y-4 pt-2">
    <Card>
      <div class="flex justify-between items-center mb-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {{ $t('route.ruleSets.title') }}
        </h3>
        <div class="flex flex-wrap items-center gap-2">
          <ModulePresets
            :load-editor="loadPresetEditor"
            kind="ruleSets"
            @applied="routeStore.fetchRuleSets()"
          />
          <button
            @click="showAddRuleSetDialog = true"
            class="px-3 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-control hover:bg-primary-700 transition-colors"
          >
            {{ $t('route.ruleSets.add') }}
          </button>
        </div>
      </div>

      <p
        v-if="localSavedMessage"
        role="status"
        class="mb-3 text-sm text-primary-600"
      >
        {{ localSavedMessage }}
      </p>
      <div
        v-if="refreshFailed"
        role="alert"
        class="mb-3 flex flex-wrap items-center gap-2 text-sm text-danger"
      >
        {{ t('route.ruleSets.refreshFailed') }}
        <Button
          variant="secondary"
          size="sm"
          :loading="loading"
          @click="refreshAfterSave"
        >
          {{ t('managed.refresh') }}
        </Button>
      </div>
      <RuleSetCollection
        :rule-sets="ruleSets"
        :loading="loading"
        :is-focused="isFocused"
        :references="referenceInfo"
        @edit="startEditRuleSet"
        @edit-file="(tag) => (localEditor = { initialTag: tag, existing: true })"
        @delete="handleDeleteRuleSet"
        @references="loadRuleSetReferences"
      >
        <template #policy="{ tag }">
          <slot
            name="policy"
            :tag="tag"
          />
        </template>
      </RuleSetCollection>
    </Card>

    <LocalRuleFileEditor
      v-if="localEditor"
      v-bind="localEditor"
      @close="localEditor = null"
      @saved="localSaved"
    />
    <!-- Add/Edit Rule Set Dialog -->
    <SplitEditor
      v-model:visible="dialogVisible"
      v-model:draft="session"
      :project="project"
      :track="track"
      :items="editorItems"
      :active-id="editingRuleSet?.original.tag"
      :create="addNew"
      :busy="saving || clientBusy"
      :error="saveError"
      @reset="saveError = ''"
      :header="editingRuleSet ? $t('route.ruleSets.modal.edit') : $t('route.ruleSets.modal.add')"
    >
      <form
        :id="formId"
        @submit.prevent="editingRuleSet ? handleUpdateRuleSet() : handleAddRuleSet()"
      >
        <fieldset
          class="grid min-w-0 gap-6 @min-[46rem]/editor:grid-cols-2"
          :disabled="saving"
        >
          <section class="grid min-w-0 content-start gap-4">
            <h3 class="text-lg font-semibold">{{ t('editor.ruleset') }}</h3>
            <Input
              v-model="currentRuleSetTag"
              :label="$t('route.ruleSets.form.tag')"
              :placeholder="$t('route.ruleSets.form.tagPlaceholder')"
              required
              :error="editingRuleSet || currentRuleSetTag ? tagError : undefined"
              :hint="editingRuleSet ? t('managed.renameSetHint') : undefined"
            />

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('route.ruleSets.form.type') }}
              </label>
              <Select
                v-model="currentRuleSetType"
                :disabled="clientBusy"
                :options="typeOptions"
                optionLabel="label"
                optionValue="value"
                :placeholder="$t('route.ruleSets.form.typePlaceholder')"
                class="w-full"
              />
            </div>

            <Input
              v-if="currentRuleSetType === 'remote'"
              v-model="currentRuleSetUrl"
              field-size="wide"
              :label="$t('route.ruleSets.form.url')"
              :placeholder="$t('route.ruleSets.form.urlPlaceholder')"
            />

            <div
              v-if="currentRuleSetType === 'local'"
              class="space-y-3"
            >
              <Button
                v-if="!editingRuleSet"
                :label="t('localRules.create')"
                @click="localEditor = { initialTag: currentRuleSetTag, existing: false }"
              />
              <Input
                v-model="currentRuleSetPath"
                :label="t('localRules.existingPath')"
                placeholder="/etc/sing-box/rules.json"
              />
            </div>
          </section>
          <section class="grid min-w-0 content-start gap-4">
            <h3
              v-if="currentRuleSetType === 'remote'"
              class="text-lg font-semibold"
            >
              {{ t('editor.download') }}
            </h3>
            <RemoteClientEditor
              v-if="modern && dialogVisible"
              v-show="currentRuleSetType === 'remote'"
              :session="session"
              :original="editingRuleSet?.original"
              @blocked="clientBlocked = $event"
              @busy="clientBusy = $event"
            />
            <div
              v-if="
                !waitingForProfile &&
                !modern &&
                currentRuleSetType === 'remote' &&
                !currentDraft.http_client
              "
            >
              <div class="flex items-center gap-1">
                <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  {{ $t('route.ruleSets.form.downloadDetour') }}
                </label>
                <FieldHelp
                  :label="$t('route.ruleSets.form.downloadDetour')"
                  :text="$t('route.ruleSets.form.detourHint')"
                />
              </div>
              <Select
                v-model="currentRuleSetDownloadDetour"
                :options="detourOptions"
                optionLabel="label"
                optionValue="value"
                :filter="detourOptions.length >= FILTER_THRESHOLD"
                :filterPlaceholder="$t('common.search')"
                :emptyFilterMessage="$t('common.noMatch')"
                :placeholder="$t('route.ruleSets.form.detourDefault')"
                class="w-full"
              />
              <ProxyLink
                v-if="currentRuleSetDownloadDetour"
                :tag="currentRuleSetDownloadDetour"
                class="text-xs"
              >
                {{ $t('proxies.openFocused', { name: currentRuleSetDownloadDetour }) }}
              </ProxyLink>
              <p
                v-if="detourWarning"
                class="mt-1.5 text-xs text-amber-600 dark:text-amber-400 leading-relaxed"
              >
                {{ detourWarning }}
              </p>
            </div>

            <Input
              v-if="currentRuleSetType === 'remote'"
              v-model="currentRuleSetUpdateInterval"
              field-size="compact"
              :label="$t('route.ruleSets.form.updateInterval')"
              :placeholder="$t('route.ruleSets.form.updateIntervalPlaceholder')"
            />
          </section>
        </fieldset>
      </form>

      <template #footer="{ blocked: editorBlocked }">
        <Button
          :label="$t('common.cancel')"
          severity="secondary"
          :disabled="saving || clientBusy"
          @click="dialogVisible = false"
        />
        <Button
          :label="editingRuleSet ? $t('common.update') : $t('common.add')"
          :loading="saving"
          :disabled="editorBlocked || !!tagError || blocked || clientBusy"
          type="submit"
          :form="formId"
        />
      </template>
    </SplitEditor>
  </div>
</template>
