<script setup lang="ts">
import SplitEditor from '../../shared/ui/editor/SplitEditor.vue'
import { ruleRecords } from '../../shared/ui/editor/records'

import type { RuleOwnership } from '../../shared/config/rules/ownership'
import { useI18n } from 'vue-i18n'
import ListSearch from '../../shared/ui/ListSearch.vue'
import { useListSearch } from '../../shared/ui/useListSearch'
import { routeRuleOutcome } from '../../shared/config/rules/routeRulePresentation'
import ModulePresets from '../../shared/config/forms/ModulePresets.vue'
import { ArrowsUpDownIcon } from '@heroicons/vue/24/outline'
import Card from '../../shared/ui/Card.vue'
import { Select } from '../../shared/ui/volt'
import Button from '../../shared/ui/Button.vue'
import RoutingRuleItem from './internal/RoutingRuleItem.vue'
import { computed } from 'vue'
import RuleListHeader from '../../shared/config/rules/RuleListHeader.vue'
import List from '../../shared/ui/List.vue'
import RouteRuleMatchers from './internal/RouteRuleMatchers.vue'
import SchemaFieldsEditor from '../../shared/config/forms/SchemaFieldsEditor.vue'
import RuleFlowPreview from '../../shared/config/rules/RuleFlowPreview.vue'
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import { ALL_MATCHER_KEYS } from '../../schemas/routeRuleMatcherFields'
import { useRoutingRules } from './internal/useRoutingRules'

const loadPresetEditor = () => import('./internal/RoutePresets.vue')
const props = defineProps<{ ownership: RuleOwnership }>()
const {
  loading,
  submitting,
  formError,
  outboundsLoading,
  rules,
  ruleKeys,
  coreCapabilities,
  editingRule,
  matchersKey,
  activeRule,
  currentAction,
  actionRetired,
  actionOptions,
  actionIsDefaulted,
  actionFields,
  actionRecord,
  flowOutcome,
  flowContinues,
  dialogVisible,
  reorder,
  openAddDialog,
  startEditRule,
  submitDeleteRule,
  submitUpdateRule,
  submitAddRule,
  changeAction,
  fetchRouteRules,
} = useRoutingRules()
const { rowsFor, ready: ownersReady, error: ownersError, refreshOwners } = props.ownership
const rows = computed(() => rowsFor(reorder.rows.value, 'route'))
const { t } = useI18n()
const { query, results } = useListSearch(
  () => reorder.rows.value,
  (rule, index) => [
    rule,
    rows.value[index]?.owner?.name,
    routeRuleOutcome(rule, t),
    t(rows.value[index]?.owner ? 'lab.trafficPolicies' : 'managed.configRule'),
  ],
)
const editorItems = computed(() =>
  ruleRecords(
    rules.value,
    ruleKeys.value,
    rowsFor(rules.value, 'route'),
    (rule) => routeRuleOutcome(rule, t),
    startEditRule,
  ),
)
import { useFocusTarget } from '../../shared/ui/useFocusTarget'
const { isFocused } = useFocusTarget(() => ownersReady.value && results.value.length > 0)
</script>

<template>
  <div class="space-y-4 pt-2">
    <Card>
      <div class="flex justify-between items-center mb-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100">
          {{ $t('route.rules.title') }}
        </h3>
        <div class="flex flex-wrap items-center gap-2">
          <ModulePresets
            v-if="!reorder.locked.value"
            :load-editor="loadPresetEditor"
            kind="routes"
            @applied="fetchRouteRules"
          />
          <!-- Reorder is a MODE, and a BATCHED one: turning it on swaps every
               row's edit/delete cluster for a drag handle, and nothing is
               written until Save — a five-row cleanup is one config write, not
               five. -->
          <template v-if="reorder.locked.value">
            <button
              @click="reorder.cancel()"
              :disabled="reorder.saving.value"
              class="px-3 py-1.5 text-sm font-medium rounded-control border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
            >
              {{ $t('route.rules.reorder.cancel') }}
            </button>
            <button
              @click="reorder.save()"
              :disabled="reorder.saving.value"
              class="px-3 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-control hover:bg-primary-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ArrowsUpDownIcon class="w-4 h-4" />
              {{
                reorder.dirty.value
                  ? $t('route.rules.reorder.save')
                  : $t('route.rules.reorder.done')
              }}
            </button>
          </template>

          <button
            v-else-if="!query.trim()"
            @click="reorder.start()"
            :disabled="rules.length < 2"
            class="px-3 py-1.5 text-sm font-medium rounded-control border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ArrowsUpDownIcon class="w-4 h-4" />
            {{ $t('route.rules.reorder.start') }}
          </button>

          <button
            v-if="!reorder.locked.value"
            @click="openAddDialog"
            class="px-3 py-1.5 text-sm font-medium bg-primary-600 text-white rounded-control hover:bg-primary-700 transition-colors"
          >
            {{ $t('route.rules.add') }}
          </button>
        </div>
      </div>

      <p
        v-if="reorder.locked.value"
        class="mb-3 text-xs text-gray-500 dark:text-gray-400"
      >
        {{ $t('route.rules.reorder.hint') }}
        <span
          v-if="reorder.dirty.value"
          class="text-amber-600 dark:text-amber-400 font-medium"
        >
          {{ $t('route.rules.reorder.dirtyHint') }}
        </span>
      </p>

      <div class="mb-3 flex items-center gap-1 text-xs text-text-secondary">
        <span>{{ $t('route.rules.priority.title') }}</span>
        <FieldHelp
          :label="$t('route.rules.priority.title')"
          :text="$t('route.rules.priority.hint')"
        />
      </div>

      <p
        v-if="ownersError"
        role="alert"
        class="text-sm text-danger"
      >
        {{ ownersError }}
        <Button
          variant="secondary"
          @click="refreshOwners"
        >
          {{ $t('managed.refresh') }}
        </Button>
      </p>
      <div
        v-if="ownersReady"
        :inert="reorder.saving.value"
        class="rule-list-region"
      >
        <ListSearch
          v-if="!reorder.locked.value"
          v-model="query"
          :label="$t('managed.search.routes')"
        />
        <RuleListHeader v-if="results.length" />
        <List
          :loading="loading"
          :empty="!results.length"
          transition
        >
          <template #empty>
            {{ $t(query.trim() ? 'common.noMatch' : 'route.rules.empty') }}
          </template>

          <!-- Keyed by rule identity, not by index — index keys would make every
             reorder a text patch, which cannot animate. `rowAttrs` carries the
             drag handlers; it is empty off reorder mode. -->
          <RoutingRuleItem
            v-for="{ item: rule, index } in results"
            :key="reorder.keyAt(index)"
            :class="{ 'focus-target': isFocused(String(index + 1)) }"
            :rule="rule"
            :owner="rows[index]?.owner"
            :index="index"
            :reorderable="reorder.locked.value"
            :row-attrs="reorder.rowAttrs(index)"
            :handle-attrs="reorder.handleAttrs(index)"
            @edit="startEditRule"
            @delete="submitDeleteRule"
          />
        </List>
      </div>
      <!-- Rows are grouped by policy ownership, so the real list waits for it;
           hold its place with the skeleton instead of an empty card. -->
      <List
        v-else-if="!ownersError"
        loading
      />
    </Card>

    <!-- Add/Edit Rule Dialog -->
    <SplitEditor
      v-model:visible="dialogVisible"
      v-model:draft="activeRule"
      :items="ownersReady && !reorder.locked.value ? editorItems : undefined"
      :active-id="editingRule ? String(editingRule.index) : undefined"
      :create="openAddDialog"
      :busy="submitting"
      :error="formError"
      @reset="formError = ''"
      :header="editingRule ? $t('route.rules.modal.edit') : $t('route.rules.modal.add')"
    >
      <div
        :key="editingRule ? `edit-${editingRule.index}` : 'add'"
        class="space-y-4"
        :inert="submitting"
        :aria-busy="submitting"
      >
        <!--
          The rule restated as sing-box will run it. The form below shows which
          fields exist; this says what they DO. Kept at the top so it reads as a
          heading the editing confirms, and it updates live.
        -->
        <RuleFlowPreview
          :rule="activeRule as Record<string, unknown>"
          :condition-keys="ALL_MATCHER_KEYS"
          label-prefix="route.rules.fields"
          :outcome="flowOutcome"
          :continues-matching="flowContinues"
          :catch-all="!flowContinues"
        />

        <div
          class="grid min-w-0 items-start gap-5 @min-[46rem]/editor:grid-cols-2 [&>section]:min-w-0"
        >
          <section class="space-y-3">
            <div class="flex items-baseline gap-2">
              <span
                class="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-pill bg-primary-100 dark:bg-primary-900/40 text-[11px] font-semibold text-primary-700 dark:text-primary-300"
              >
                1
              </span>
              <h4 class="text-sm font-semibold text-gray-900 dark:text-gray-100">
                {{ $t('route.rules.flow.whenHeading') }}
              </h4>
              <span class="text-xs text-gray-500 dark:text-gray-400">
                {{ $t('route.rules.flow.whenHint') }}
              </span>
            </div>

            <!-- Remounted per dialog open (:key) so the collapse state is decided
               from the rule as loaded, not from the previous edit. -->
            <!-- The key also changes when /core answers, so a dialog opened
               before the capabilities arrived re-derives its gated fields. -->
            <RouteRuleMatchers
              :key="`${matchersKey}-${coreCapabilities ? 'core' : 'nocore'}`"
              v-model="activeRule"
              :capabilities="coreCapabilities"
            />
          </section>

          <section
            class="grid content-start gap-3 border-t border-border-light pt-4 @min-[46rem]/editor:border-l @min-[46rem]/editor:border-t-0 @min-[46rem]/editor:pt-0 @min-[46rem]/editor:pl-5"
          >
            <div class="flex items-baseline gap-2">
              <span
                class="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-pill bg-primary-100 dark:bg-primary-900/40 text-[11px] font-semibold text-primary-700 dark:text-primary-300"
              >
                2
              </span>
              <h4 class="text-sm font-semibold text-gray-900 dark:text-gray-100">
                {{ $t('route.rules.flow.thenHeading') }}
              </h4>
            </div>

            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('route.rules.fields.action') }}
              </label>
              <Select
                :modelValue="currentAction"
                @update:modelValue="changeAction"
                :options="actionOptions"
                optionLabel="label"
                optionValue="value"
                filter
                :filterPlaceholder="$t('common.search')"
                :emptyFilterMessage="$t('common.noMatch')"
                :placeholder="$t('route.rules.placeholders.action')"
                class="w-full"
              />
              <p
                v-if="actionRetired"
                role="alert"
                class="mt-1 text-sm text-red-600 dark:text-red-400"
              >
                {{ $t('route.rules.errors.directRemoved') }}
              </p>
              <p
                v-else-if="actionIsDefaulted"
                class="mt-1 text-xs text-gray-500 dark:text-gray-400"
              >
                {{ $t('route.rules.actionDefaultHint') }}
              </p>
            </div>

            <!--
            Everything the action owns, from the generated inventory. Replaces six
            hand-written v-if blocks that covered 9 of the 45 fields across the
            seven actions, offered no `direct` action at all, and left
            `route-options` unable to reach seven of its ten.

            :key remounts on action change so the previous action's added-field
            state does not leak — same reason matchersKey exists above.
          -->
            <SchemaFieldsEditor
              v-if="!actionRetired"
              :key="currentAction"
              v-model="actionRecord"
              :fields="actionFields"
              :empty-hint="$t('route.rules.hints.hijackDns')"
            />
          </section>
        </div>
      </div>

      <template #footer="{ blocked: editorBlocked }">
        <Button
          :label="$t('common.cancel')"
          severity="secondary"
          :disabled="submitting"
          @click="dialogVisible = false"
        />
        <Button
          :label="editingRule ? $t('common.update') : $t('common.add')"
          :loading="submitting"
          :disabled="
            editorBlocked ||
            submitting ||
            actionRetired ||
            (currentAction === 'route' && outboundsLoading)
          "
          @click="editingRule ? submitUpdateRule() : submitAddRule()"
        />
      </template>
    </SplitEditor>
  </div>
</template>
