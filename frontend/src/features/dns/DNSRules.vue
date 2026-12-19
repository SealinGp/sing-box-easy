<script setup lang="ts">
import SplitEditor from '../../shared/ui/editor/SplitEditor.vue'
import { ruleRecords } from '../../shared/ui/editor/records'

import type { RuleOwnership, RuleRow } from '../../shared/config/rules/ownership'
import type { Component } from 'vue'
import { useI18n } from 'vue-i18n'
import ListSearch from '../../shared/ui/ListSearch.vue'
import { useListSearch } from '../../shared/ui/useListSearch'
import IconButton from '../../shared/ui/IconButton.vue'
import Button from '../../shared/ui/Button.vue'
import Card from '../../shared/ui/Card.vue'
import { computed, ref, watch, onMounted } from 'vue'
import { useRuleReorder } from '../../shared/config/rules/useRuleReorder'
import RuleListHeader from '../../shared/config/rules/RuleListHeader.vue'
import List from '../../shared/ui/List.vue'
import DNSRuleItem from './internal/DNSRuleItem.vue'
import { ContextPanel, Select } from '../../shared/ui/volt'
import DNSConditionEditor from '../../shared/config/forms/DNSConditionEditor.vue'
import RoutingConditionNode from '../../shared/config/rules/RoutingConditionNode.vue'
import { dnsConditionTree, dnsRuleOutcome } from '../../shared/config/rules/dnsRulePresentation'
import SchemaFieldsEditor from '../../shared/config/forms/SchemaFieldsEditor.vue'
import RuleFlowPreview from '../../shared/config/rules/RuleFlowPreview.vue'
import DNSParallelGroupDialog from './internal/DNSParallelGroupDialog.vue'
import { PlusIcon, ArrowsUpDownIcon, BoltIcon } from '@heroicons/vue/24/outline'
import { useDNSRules } from './internal/useDNSRules'

import DNSVerifyDialog from './internal/DNSVerifyDialog.vue'
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
const verification = ref<RuleRow | null>(null)
const admin = ref(false)
onMounted(() =>
  props
    .canManage()
    .then((value) => (admin.value = value))
    .catch(() => {}),
)
const props = defineProps<{
  canManage: () => Promise<boolean>
  ownership: RuleOwnership
  policyBlock: Component
}>()
const {
  loading,
  dnsRules,
  ruleKeys,
  showRuleModal,
  saveError,
  conditionsKey,
  editingIndex,
  isEditMode,
  currentRule,
  currentAction,
  actionFields,
  conditionKeys,
  flowOutcome,
  flowContinues,
  changeAction,
  actionTypes,
  ruleSetOptions,
  openAddRuleModal,
  openEditRuleModal,
  closeRuleModal,
  handleSaveRule,
  showDeleteConfirm,
  deletingIndex,
  openDeleteConfirm,
  closeDeleteConfirm,
  handleDeleteRule,
  showParallelModal,
  canBuildParallelGroup,
  handleCreateParallelGroup,
  orphanRespondIndices,
  persistOrder,
} = useDNSRules()
const { rowsFor, ready: ownersReady, error: ownersError, refreshOwners } = props.ownership
watch(showParallelModal, () => {
  saveError.value = ''
})
const sourceRows = computed(() => rowsFor(dnsRules.value, 'dns'))
const reorder = useRuleReorder(sourceRows, async (order) => {
  const indices = order.flatMap((position) => {
    const row = sourceRows.value[position]!
    return Array.from({ length: row.end - row.index }, (_, i) => row.index + i)
  })
  await persistOrder(indices)
})
const { t } = useI18n()
const { query, results } = useListSearch(
  () => reorder.rows.value,
  (row) => [
    dnsRules.value.slice(row.index, row.end),
    row.owner?.name,
    t(row.owner ? 'lab.trafficPolicies' : 'managed.configRule'),
    row.servers.length > 1
      ? t('managed.parallelVia', { servers: row.servers.join(' + ') })
      : dnsRuleOutcome(dnsRules.value[row.index]!, t),
  ],
)
const editorItems = computed(() =>
  ruleRecords(
    dnsRules.value,
    ruleKeys.value,
    sourceRows.value,
    (rule) => dnsRuleOutcome(rule, t),
    openEditRuleModal,
  ),
)
</script>

<template>
  <div class="space-y-4 pt-2">
    <Card>
      <header class="section-toolbar">
        <h1>{{ $t('dns.rules.heading') }}</h1>
        <div class="section-toolbar-actions">
          <!-- Reorder is a MODE, and a BATCHED one: turning it on swaps the index
           column for a drag handle and hides edit/delete, and nothing is
           written until Save — a five-row cleanup is one config write, not
           five. -->
          <template v-if="reorder.locked.value">
            <Button
              @click="reorder.cancel()"
              variant="secondary"
              :disabled="reorder.saving.value"
            >
              {{ $t('dns.rules.reorder.cancel') }}
            </Button>
            <Button
              @click="reorder.save()"
              variant="primary"
              :disabled="reorder.saving.value"
            >
              <ArrowsUpDownIcon class="h-4 w-4" />
              {{
                reorder.dirty.value ? $t('dns.rules.reorder.save') : $t('dns.rules.reorder.done')
              }}
            </Button>
          </template>

          <Button
            v-else-if="dnsRules.length > 1 && !query.trim()"
            @click="reorder.start()"
            variant="secondary"
          >
            <ArrowsUpDownIcon class="h-4 w-4" />
            {{ $t('dns.rules.reorder.start') }}
          </Button>

          <!-- Only with a core that has evaluate/respond: on an older one this
           would build a config that fails `sing-box check`. -->
          <Button
            v-if="canBuildParallelGroup && !reorder.locked.value"
            @click="showParallelModal = true"
            variant="secondary"
          >
            <BoltIcon class="h-4 w-4" />
            {{ $t('dns.rules.parallel.add') }}
          </Button>

          <Button
            v-if="!reorder.locked.value"
            @click="openAddRuleModal"
            variant="primary"
          >
            <PlusIcon class="h-4 w-4" />
            {{ $t('dns.rules.add') }}
          </Button>
        </div>
      </header>

      <p
        v-if="reorder.locked.value"
        class="mb-2 text-xs text-gray-500 dark:text-gray-400"
      >
        {{ $t('dns.rules.reorder.hint') }}
        <span
          v-if="reorder.dirty.value"
          class="text-amber-600 dark:text-amber-400 font-medium"
        >
          {{ $t('dns.rules.reorder.dirtyHint') }}
        </span>
      </p>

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
        class="rule-list-region [--rule-actions-width:6.5rem]"
      >
        <ListSearch
          v-if="!reorder.locked.value"
          v-model="query"
          :label="$t('managed.search.dns')"
        />
        <RuleListHeader v-if="results.length" />
        <List
          :loading="loading && !dnsRules.length"
          :empty="!results.length"
          transition
        >
          <template #empty>
            <p class="mb-3">{{ $t(query.trim() ? 'common.noMatch' : 'dns.rules.empty') }}</p>
            <Button
              v-if="!query.trim() && !reorder.locked.value"
              @click="openAddRuleModal"
            >
              {{ $t('dns.rules.addFirst') }}
            </Button>
          </template>
          <template
            v-for="{ item: row, index: position } in results"
            :key="reorder.keyAt(position)"
          >
            <component
              :is="policyBlock"
              v-if="row.owner || row.end - row.index > 1"
              :row="row"
              v-bind="reorder.rowAttrs(position)"
              :handle="reorder.locked.value ? reorder.handleAttrs(position) : undefined"
              :rules="dnsRules"
              @adopted="refreshOwners"
            >
              <template #extra-actions>
                <Button
                  variant="ghost"
                  size="sm"
                  :title="t('dns.verify.action')"
                  :aria-label="t('dns.verify.action')"
                  @click="verification = row"
                >
                  <MagnifyingGlassIcon class="h-4 w-4" />
                </Button>
              </template>
              <template #native>
                <DNSRuleItem
                  v-for="i in row.end - row.index"
                  :key="i"
                  :rule="dnsRules[row.index + i - 1]!"
                  :index="row.index + i - 1"
                  :reorderable="false"
                  :orphan="false"
                  :row-attrs="{}"
                  :handle-attrs="{}"
                  @edit="openEditRuleModal(row.index + i - 1, dnsRules[row.index + i - 1]!)"
                  @delete="openDeleteConfirm(row.index + i - 1)"
                />
              </template>
            </component>
            <DNSRuleItem
              v-else
              :rule="dnsRules[row.index]!"
              :index="row.index"
              :reorderable="reorder.locked.value"
              :row-attrs="reorder.rowAttrs(position)"
              :handle-attrs="reorder.handleAttrs(position)"
              :orphan="orphanRespondIndices.has(row.index)"
              @edit="openEditRuleModal(row.index, dnsRules[row.index]!)"
              @delete="openDeleteConfirm(row.index)"
            >
              <template #extra-actions>
                <Button
                  variant="ghost"
                  size="sm"
                  :title="t('dns.verify.action')"
                  :aria-label="t('dns.verify.action')"
                  @click="verification = row"
                >
                  <MagnifyingGlassIcon class="h-4 w-4" />
                </Button>
              </template>
            </DNSRuleItem>
          </template>
        </List>
      </div>
      <!-- Rows are grouped by policy ownership, so the real list waits for it;
           hold its place with the skeleton instead of an empty card. -->
      <List
        v-else-if="!ownersError"
        loading
      />
    </Card>

    <DNSVerifyDialog
      v-if="verification"
      :rules="dnsRules.slice(verification.index, verification.end)"
      :position="verification.index + 1"
      :admin="admin"
      @close="verification = null"
    />
    <!-- Add/Edit DNS Rule Modal -->
    <SplitEditor
      :visible="showRuleModal"
      v-model:draft="currentRule"
      :items="ownersReady && !reorder.locked.value ? editorItems : undefined"
      :active-id="isEditMode ? String(editingIndex) : undefined"
      :create="openAddRuleModal"
      :error="saveError"
      @reset="saveError = ''"
      :busy="loading"
      @update:visible="closeRuleModal"
      :header="isEditMode ? $t('dns.rules.modal.edit') : $t('dns.rules.modal.add')"
    >
      <fieldset
        :disabled="loading"
        :inert="loading"
        class="min-w-0 space-y-4"
      >
        <!--
          The rule restated as sing-box will run it. The form shows which fields
          exist; this says what they DO. Same component the route rule dialog
          uses — only the outcome phrase and the condition list differ.
        -->
        <div
          v-if="currentRule.type === 'logical'"
          class="space-y-2 rounded-control bg-bg-secondary p-3 text-sm"
        >
          <RoutingConditionNode
            :node="dnsConditionTree(currentRule)"
            label-prefix="dns.rules.form.fields"
          />
          <p class="font-medium">{{ flowOutcome }}</p>
        </div>
        <RuleFlowPreview
          v-else
          :rule="currentRule"
          :condition-keys="conditionKeys"
          label-prefix="dns.rules.form.fields"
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
                {{
                  $t(
                    currentRule.type === 'logical'
                      ? 'dns.rules.logical.when'
                      : 'dns.rules.form.whenHeading',
                  )
                }}
              </h4>
              <span
                v-if="currentRule.type !== 'logical'"
                class="text-xs text-gray-500 dark:text-gray-400"
              >
                {{ $t('dns.rules.form.whenHint') }}
              </span>
            </div>

            <!-- Remounted per modal open (:key) so the collapse state is decided
               from the rule as loaded, not from the previous edit. -->
            <DNSConditionEditor
              :key="conditionsKey"
              v-model="currentRule"
              :rule-set-options="ruleSetOptions"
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
                {{ $t('dns.rules.form.thenHeading') }}
              </h4>
            </div>

            <!--
            The action select stays outside the schema editor, exactly as the
            type select does in DNSServers.vue: it is the discriminator that
            CHOOSES the field set, so it cannot be one of the fields.
          -->
            <div>
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('dns.rules.form.action') }}
              </label>
              <Select
                class="w-full"
                optionLabel="label"
                optionValue="value"
                :modelValue="currentAction"
                :options="actionTypes"
                @update:modelValue="changeAction"
              />
            </div>

            <!--
            Everything the action owns, from the generated inventory. Replaces
            three hand-written v-if blocks that covered 3 of 15 fields and left
            `route-options` with an empty form body.

            :key remounts on action change so the previous action's added-field
            state does not leak — same reason conditionsKey exists above.
          -->
            <SchemaFieldsEditor
              :key="currentAction"
              v-model="currentRule"
              :fields="actionFields"
            />
          </section>
        </div>
      </fieldset>

      <template #footer="{ blocked: editorBlocked }">
        <Button
          @click="closeRuleModal"
          :disabled="loading"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <Button
          @click="handleSaveRule"
          variant="primary"
          :disabled="editorBlocked || loading"
          :loading="loading"
        >
          {{ isEditMode ? $t('common.update') : $t('common.add') }}
        </Button>
      </template>
    </SplitEditor>

    <DNSParallelGroupDialog
      v-model:visible="showParallelModal"
      :existing-rules="dnsRules as any"
      :rule-set-options="ruleSetOptions"
      :saving="loading"
      :error="saveError"
      @reset="saveError = ''"
      @create="handleCreateParallelGroup"
    />

    <!-- Delete Confirmation Modal -->
    <ContextPanel
      :visible="showDeleteConfirm"
      @update:visible="
        (v: boolean) => {
          if (!v) closeDeleteConfirm()
        }
      "
      :header="$t('dns.rules.del.title')"
      modal
      class="w-full max-w-md"
    >
      <p class="text-gray-700 dark:text-gray-300">
        {{ $t('dns.rules.del.confirm', { index: deletingIndex + 1 }) }}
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
          @click="handleDeleteRule"
          :disabled="loading"
        />
      </template>
    </ContextPanel>
  </div>
</template>
