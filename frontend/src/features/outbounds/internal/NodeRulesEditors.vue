<script setup lang="ts">
import EndpointMembers from './EndpointMembers.vue'
import NestedGroups from './NestedGroups.vue'
import SplitEditor from '../../../shared/ui/editor/SplitEditor.vue'

import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
import FieldHelp from '../../../shared/ui/FieldHelp.vue'
import IconButton from '../../../shared/ui/IconButton.vue'
import Button from '../../../shared/ui/Button.vue'
import Input from '../../../shared/ui/Input.vue'
import SearchPicker from '../../../shared/ui/SearchPicker.vue'
import { Select } from '../../../shared/ui/volt'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { computed, inject } from 'vue'
import { nodeRulesPageKey } from './nodeRulesPageContext'
const state = inject(nodeRulesPageKey)!
const {
  t,
  filters,
  groups,
  notice,
  savingEditor,
  startEditFilter,
  startCreateFilter,
  startEditGroup,
  startCreateGroup,
  keywords,
  outboundTypeOptions,
  matcherTypeOptions,
  editingFilterId,
  filterForm,
  endpointTags,
  nodeOptions,
  countryOptions,
  cancelFilterEdit,
  addMatcher,
  removeMatcher,
  addMatcherNode,
  addCodeMatcher,
  addExclude,
  removeExclude,
  addExcludeNode,
  saveFilter,
  editingGroupId,
  groupForm,
  addGroupTag,
  removeGroupTag,
  cancelGroupEdit,
  toggleGroupFilter,
  saveGroup,
} = state
const filterItems = computed(() =>
  filters.value.map((f) => ({
    id: f.id,
    title: f.name,
    type: f.outbound_type,
    detail: 'P' + f.priority,
    source: f,
    select: () => startEditFilter(f),
  })),
)
const directTags = computed(() =>
  groupForm.extra_tags.filter(
    (tag) =>
      !groups.value.some((g) => g.name === tag) &&
      !state.preview.value?.endpoint_refs?.some((e) => e.tag === tag),
  ),
)
const groupItems = computed(() =>
  groups.value.map((g) => ({
    id: g.id,
    title: g.name,
    detail: 'P' + g.priority,
    source: g,
    select: () => startEditGroup(g),
  })),
)
</script>
<template>
  <SplitEditor
    :visible="editingFilterId !== null"
    :draft="filterForm"
    @update:draft="Object.assign(filterForm, $event)"
    :active-id="editingFilterId || undefined"
    :items="filterItems"
    :create="startCreateFilter"
    :busy="savingEditor"
    :error="notice"
    @reset="notice = ''"
    @update:visible="cancelFilterEdit"
    :header="editingFilterId ? t('nodeRules.modal.editFilter') : t('nodeRules.modal.addFilter')"
  >
    <div class="@container grid gap-4 @min-[46rem]/editor:grid-cols-2 [&>*]:min-w-0">
      <section class="col-span-full space-y-2.5">
        <h4 class="text-xs font-semibold text-text-secondary">{{ t('nodeRules.form.basics') }}</h4>
        <div
          class="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-3 @min-[32rem]:grid-cols-[minmax(0,1fr)_9rem_6rem] [&>*]:min-w-0"
        >
          <Input
            class="col-span-full @min-[32rem]:col-auto"
            v-model="filterForm.name"
            :label="t('nodeRules.form.name')"
            :placeholder="t('nodeRules.filterName')"
          />
          <div class="min-w-0">
            <label
              for="filter-outbound-type"
              class="mb-1 block text-sm font-medium text-text-secondary"
            >
              {{ t('nodeRules.form.outboundType') }}
            </label>
            <Select
              input-id="filter-outbound-type"
              class="w-full min-w-0"
              v-model="filterForm.outbound_type"
              :options="outboundTypeOptions"
              optionLabel="label"
              optionValue="value"
            />
          </div>
          <Input
            v-model.number="filterForm.priority"
            :label="t('nodeRules.form.priority')"
            :hint="t('nodeRules.form.priorityHint')"
            type="number"
          />
        </div>
      </section>

      <!-- Rule Matchers Section -->
      <div class="space-y-2.5 border-t border-gray-100 dark:border-gray-800 pt-3">
        <h4
          class="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider flex flex-wrap items-center gap-1.5"
        >
          {{ t('editor.match') }}
        </h4>

        <!-- Existing Matchers list -->
        <div class="space-y-2">
          <div
            v-for="(m, idx) in filterForm.matchers"
            :key="idx"
            class="flex gap-2 items-center bg-gray-50 dark:bg-slate-800/40 p-1.5 rounded-control border border-gray-100 dark:border-gray-800/50"
          >
            <Select
              class="w-[clamp(5rem,27cqi,8rem)] min-w-0 shrink-0"
              v-model="m.type"
              :aria-label="t('nodeRules.form.matcherType')"
              :options="matcherTypeOptions"
              optionLabel="label"
              optionValue="value"
            />
            <input
              v-model="m.value"
              class="bg-transparent min-w-0 w-0 flex-1 text-sm text-text-primary focus:outline-none border-none py-1 px-2"
              :aria-label="t('nodeRules.matcherValue')"
              :placeholder="t('nodeRules.matcherValue')"
            />
            <IconButton
              action="delete"
              @click="removeMatcher(idx)"
            />
          </div>
          <div
            v-if="!filterForm.matchers.length"
            class="text-xs text-gray-400 text-center py-2 bg-gray-50/40 dark:bg-slate-800/10 rounded-control border border-dashed border-border"
          >
            {{ t('nodeRules.form.emptyMatchers') }}
          </div>
        </div>

        <!-- Add Matcher Buttons -->
        <div class="flex flex-wrap gap-2 items-center">
          <button
            type="button"
            @click="addMatcher('keyword')"
            class="border border-primary-200 dark:border-primary-800 hover:bg-primary-50 dark:hover:bg-primary-950/20 text-primary-600 dark:text-primary-400 text-xs font-semibold px-2 py-1 rounded-control transition-colors cursor-pointer"
          >
            + {{ t('nodeRules.form.addKeyword') }}
          </button>
          <button
            type="button"
            @click="addMatcher('emoji')"
            class="border border-primary-200 dark:border-primary-800 hover:bg-primary-50 dark:hover:bg-primary-950/20 text-primary-600 dark:text-primary-400 text-xs font-semibold px-2 py-1 rounded-control transition-colors cursor-pointer"
          >
            + {{ t('nodeRules.form.addEmoji') }}
          </button>

          <!--
              Node Picker: adds an exact-tag keyword matcher. This is how a
              `direct` outbound joins a filter — the matcher never collects one
              automatically, so without an explicit pick it is unreachable.
            -->
          <SearchPicker
            v-if="endpointTags.length"
            :options="nodeOptions"
            :placeholder="t('nodeRules.includeNode')"
            :empty-message="t('nodeRules.noNodeMatches')"
            input-class="w-full min-w-0"
            class="min-w-0 flex-[1_1_10rem]"
            panel-class="w-64"
            @select="addMatcherNode"
          />

          <!-- Country Picker Searchable Input -->
          <!-- The whole catalog is offered uncapped (`:limit="0"`): it is a
              fixed ~200 countries, not a subscription that grows. -->
          <SearchPicker
            v-if="keywords.length"
            :options="countryOptions"
            :limit="0"
            :placeholder="t('nodeRules.addCountry')"
            :empty-message="t('nodeRules.noCodeMatches')"
            input-class="w-full min-w-0"
            class="min-w-0 flex-[1_1_10rem]"
            panel-class="w-60"
            @select="addCodeMatcher"
          />
        </div>
      </div>

      <!-- Rule Excludes Section -->
      <div class="space-y-2.5 border-t border-gray-100 dark:border-gray-800 pt-3">
        <h4
          class="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider flex flex-wrap items-center gap-1.5"
        >
          {{ t('editor.exclude') }}
        </h4>

        <!-- Existing Excludes list -->
        <div class="space-y-2">
          <div
            v-for="(m, idx) in filterForm.excludes"
            :key="idx"
            class="flex gap-2 items-center bg-red-50/20 dark:bg-red-950/5 p-1.5 rounded-control border border-red-100/50 dark:border-red-950/20"
          >
            <Select
              class="w-[clamp(5rem,27cqi,8rem)] min-w-0 shrink-0"
              v-model="m.type"
              :aria-label="t('nodeRules.form.matcherType')"
              :options="matcherTypeOptions"
              optionLabel="label"
              optionValue="value"
            />
            <input
              v-model="m.value"
              class="bg-transparent min-w-0 w-0 flex-1 text-sm text-text-primary focus:outline-none border-none py-1 px-2"
              :aria-label="t('nodeRules.matcherValue')"
              :placeholder="t('nodeRules.matcherValue')"
            />
            <IconButton
              action="delete"
              @click="removeExclude(idx)"
            />
          </div>
          <div
            v-if="!filterForm.excludes.length"
            class="text-xs text-gray-400 text-center py-2 bg-gray-50/40 dark:bg-slate-800/10 rounded-control border border-dashed border-border"
          >
            {{ t('nodeRules.form.emptyExcludes') }}
          </div>
        </div>

        <!-- Add Exclude Buttons -->
        <div class="flex flex-wrap gap-2 items-center">
          <button
            type="button"
            @click="addExclude('keyword')"
            class="border border-red-200 dark:border-red-900/50 hover:bg-red-50/10 dark:hover:bg-red-950/20 text-red-600 dark:text-red-400 text-xs font-semibold px-2 py-1 rounded-control transition-colors cursor-pointer"
          >
            + {{ t('nodeRules.form.addExcludeKeyword') }}
          </button>

          <!-- Node Picker Searchable Input -->
          <SearchPicker
            v-if="endpointTags.length"
            :options="nodeOptions"
            tone="danger"
            :placeholder="t('nodeRules.excludeNode')"
            :empty-message="t('nodeRules.noNodeMatches')"
            input-class="w-full min-w-0"
            class="min-w-0 flex-[1_1_10rem]"
            panel-class="w-64"
            @select="addExcludeNode"
          />
        </div>
      </div>

      <section
        v-if="filterForm.outbound_type === 'urltest'"
        class="col-span-full space-y-2.5 border-t border-border pt-3"
      >
        <h4 class="text-xs font-semibold text-text-secondary">
          {{ t('nodeRules.form.healthCheck') }}
        </h4>
        <div
          class="grid grid-cols-[minmax(0,8rem)_minmax(0,8rem)] gap-3 @min-[32rem]:grid-cols-[minmax(0,1fr)_6rem_7rem] [&>*]:min-w-0"
        >
          <Input
            class="col-span-full @min-[32rem]:col-auto"
            v-model="filterForm.test_url"
            :label="t('nodeRules.form.testUrl')"
            placeholder="https://www.gstatic.com/generate_204"
          />
          <Input
            v-model="filterForm.test_interval"
            :label="t('nodeRules.form.interval')"
            :hint="t('nodeRules.intervalHint')"
            placeholder="3m"
          />
          <Input
            v-model.number="filterForm.test_tolerance"
            :label="t('nodeRules.form.tolerance')"
            type="number"
            min="0"
            placeholder="200"
          />
        </div>
      </section>
    </div>

    <template #footer="{ blocked }">
      <Button
        variant="secondary"
        size="sm"
        class="max-md:min-h-11 max-md:min-w-16"
        action
        @click="cancelFilterEdit"
      >
        {{ t('nodeRules.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        class="max-md:min-h-11 max-md:min-w-16"
        action
        :disabled="blocked"
        :loading="savingEditor"
        @click="saveFilter"
      >
        {{ t('nodeRules.save') }}
      </Button>
    </template>
  </SplitEditor>

  <!-- Create/Edit Group Modal -->
  <SplitEditor
    :visible="editingGroupId !== null"
    :draft="groupForm"
    @update:draft="Object.assign(groupForm, $event)"
    :active-id="editingGroupId || undefined"
    :items="groupItems"
    :create="startCreateGroup"
    :busy="savingEditor"
    :error="notice"
    @reset="notice = ''"
    @update:visible="cancelGroupEdit"
    :header="editingGroupId ? t('nodeRules.modal.editGroup') : t('nodeRules.modal.addGroup')"
  >
    <div class="grid gap-5 @min-[46rem]/editor:grid-cols-2 [&>*]:min-w-0">
      <Input
        v-model="groupForm.name"
        :label="t('editor.name')"
        :placeholder="t('nodeRules.groupName')"
      />
      <Input
        v-model.number="groupForm.priority"
        type="number"
        :label="t('editor.priority')"
        :hint="t('editor.order')"
      />

      <div class="space-y-2">
        <label class="block text-xs font-semibold text-gray-500 dark:text-gray-400">
          {{ t('editor.include') }}
        </label>
        <div class="flex flex-wrap gap-2 pt-1">
          <button
            v-for="f in filters"
            :key="f.id"
            type="button"
            :aria-pressed="groupForm.filter_ids.includes(f.id)"
            @click="toggleGroupFilter(f.id)"
            class="min-h-9 max-md:min-h-11 cursor-pointer rounded-control border px-3 py-1.5 text-sm font-semibold break-all transition-colors focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none"
            :class="
              groupForm.filter_ids.includes(f.id)
                ? 'bg-primary-600 border-primary-600 text-white'
                : 'bg-gray-50 dark:bg-slate-800 border-border text-gray-750 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700'
            "
          >
            {{ f.name }}
          </button>
        </div>
        <div
          v-if="!filters.length"
          class="text-xs text-gray-400 py-1"
        >
          {{ t('editor.noFilters') }}
        </div>
      </div>

      <NestedGroups :key="editingGroupId ?? undefined" />
      <EndpointMembers />

      <!--
          Outbounds named directly. Separate from the filter chips above
          because they are a different kind of member: a `direct` outbound is
          never collected by a filter's matchers, so it can only reach a group
          through here.
        -->
      <div class="space-y-2 border-t border-gray-100 dark:border-gray-800 pt-3">
        <label class="block text-xs font-semibold text-gray-500 dark:text-gray-400">
          {{ t('nodeRules.groupExtraTags') }}
          <FieldHelp
            :label="t('nodeRules.groupExtraTags')"
            :text="t('nodeRules.groupExtraTagsHint')"
          />
        </label>

        <div
          v-if="directTags.length"
          class="flex flex-wrap gap-1"
        >
          <span
            v-for="tag in directTags"
            :key="tag"
            class="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-control text-[11px] bg-emerald-50/60 dark:bg-emerald-950/10 border border-emerald-200/50 dark:border-emerald-900/30 text-emerald-700 dark:text-emerald-400 font-medium"
          >
            <ProxyLink
              :tag="tag"
              class="min-w-0 wrap-anywhere"
            />
            <TooltipTarget
              as="button"
              type="button"
              :text="t('nodeRules.form.removeMember', { tag })"
              :aria-label="t('nodeRules.form.removeMember', { tag })"
              class="grid size-8 shrink-0 max-md:size-11 cursor-pointer place-items-center rounded-control hover:text-danger focus-visible:outline-2 focus-visible:outline-primary"
              @click="removeGroupTag(tag)"
            >
              <XMarkIcon
                class="size-4"
                aria-hidden="true"
              />
            </TooltipTarget>
          </span>
        </div>

        <SearchPicker
          v-if="endpointTags.length"
          :options="nodeOptions"
          :placeholder="t('nodeRules.groupAddTag')"
          :empty-message="t('nodeRules.noNodeMatches')"
          @select="addGroupTag"
        />
        <div
          v-else
          class="text-xs text-gray-400 py-1"
        >
          {{ t('nodeRules.groupTagsEmpty') }}
        </div>
      </div>
    </div>

    <template #footer="{ blocked }">
      <Button
        variant="secondary"
        size="sm"
        class="max-md:min-h-11 max-md:min-w-16"
        action
        @click="cancelGroupEdit"
      >
        {{ t('nodeRules.cancel') }}
      </Button>
      <Button
        variant="primary"
        size="sm"
        class="max-md:min-h-11 max-md:min-w-16"
        action
        :disabled="blocked"
        :loading="savingEditor"
        @click="saveGroup"
      >
        {{ t('nodeRules.save') }}
      </Button>
    </template>
  </SplitEditor>
</template>
