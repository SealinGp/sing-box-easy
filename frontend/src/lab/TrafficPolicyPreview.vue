<script setup lang="ts">
import {
  PlusIcon,
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  CheckCircleIcon,
} from '@heroicons/vue/24/outline'
import Button from '../shared/ui/Button.vue'
import Card from '../shared/ui/Card.vue'
import Textarea from '../shared/ui/Textarea.vue'
import IconButton from '../shared/ui/IconButton.vue'
import Select from '../shared/ui/volt/Select.vue'
import Popover from '../shared/ui/volt/Popover.vue'
import DNSGroupForm from '../features/traffic-policy/DNSGroupForm.vue'
import { previewDNSServers } from './dnsGroupPreview'
import type { ManagedGroup } from '../features/traffic-policy/managedGroup'
import TrafficPolicyOutcome from './TrafficPolicyOutcome.vue'
import { useTrafficPolicyPreview } from './useTrafficPolicyPreview'
const props = defineProps<{ groups: ManagedGroup[] }>()
const emit = defineEmits<{ manageGroups: []; groupCreated: [group: ManagedGroup] }>()
const {
  previewView,
  t,
  kinds,
  profiles,
  dnsSelect,
  dnsSearch,
  groupPopover,
  groupPopoverOpen,
  newGroup,
  showGroupPopover,
  dnsSearchKeydown,
  dnsCreateKeydown,
  createFromDNSSearch,
  saveQuickGroup,
  groupPopoverHidden,
  open,
  conditions,
  sequence,
  mode,
  outbound,
  dns,
  fallback,
  useGroup,
  returnToDNS,
  attempted,
  saving,
  feedback,
  editor,
  trigger,
  saved,
  hasIP,
  effectiveDNS,
  profile,
  matchText,
  responsePrefix,
  configurationJSON,
  conditionError,
  start,
  close,
  save,
} = useTrafficPolicyPreview(props, emit)
defineExpose({ useGroup, returnToDNS })
</script>

<template>
  <section
    id="traffic-policy"
    aria-labelledby="traffic-policy-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-xs font-medium uppercase tracking-wider text-text-secondary">
          {{ t('lab.interactionPreview') }}
        </p>
        <h2
          id="traffic-policy-title"
          class="mt-1 text-xl font-semibold"
        >
          {{ t('lab.trafficPolicies') }}
        </h2>
        <p class="mt-1 text-sm text-text-secondary">
          {{ t('lab.oneMatchATrafficDestinationAndADnsDecision') }}
        </p>
      </div>
      <span class="text-xs text-text-secondary">
        {{ t('lab.sampleDataChangesStayInThisPage') }}
      </span>
    </div>
    <Card
      padding="none"
      class="overflow-hidden"
    >
      <div class="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 class="font-semibold">{{ t('lab.yourPolicies') }}</h3>
          <p class="mt-1 text-xs text-text-secondary">
            {{ t('lab.decideWhereTrafficGoesAndHowItsNamesAreResolved') }}
          </p>
        </div>
        <div ref="trigger">
          <Button
            :disabled="open"
            :aria-expanded="open"
            aria-controls="traffic-policy-editor"
            @click="start"
          >
            <PlusIcon
              class="h-4 w-4"
              aria-hidden="true"
            />
            {{ t('lab.addTrafficPolicy') }}
          </Button>
        </div>
      </div>
      <Transition name="policy-expand">
        <div
          v-if="open"
          id="traffic-policy-editor"
          ref="editor"
          class="policy-expansion"
          @keydown.esc.stop="close"
        >
          <div class="min-h-0 overflow-hidden">
            <form
              class="border-t border-border"
              @submit.prevent="save"
            >
              <fieldset
                :disabled="saving"
                class="grid min-w-0 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
              >
                <div class="min-w-0 space-y-6 p-4 sm:p-5">
                  <div>
                    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h4 class="text-sm font-semibold">{{ t('lab.1MatchTraffic') }}</h4>
                      <Select
                        v-model="mode"
                        :aria-label="t('lab.conditionLogic')"
                        :options="[
                          { label: t('lab.matchAnyRowOr'), value: 'or' },
                          { label: t('lab.matchAllRowsAnd'), value: 'and' },
                        ]"
                        option-label="label"
                        option-value="value"
                      />
                    </div>
                    <div
                      v-for="(condition, index) in conditions"
                      :key="condition.id"
                      class="mb-3 space-y-2"
                    >
                      <p
                        v-if="index"
                        class="text-xs font-semibold text-text-secondary"
                      >
                        {{ mode === 'or' ? 'OR' : 'AND' }}
                      </p>
                      <div class="flex items-end gap-2">
                        <div class="min-w-0 flex-1">
                          <label
                            :for="`policy-kind-${condition.id}`"
                            class="mb-1 block text-xs text-text-secondary"
                          >
                            {{ t('lab.condition') }} {{ index + 1 }}
                          </label>
                          <Select
                            v-model="condition.kind"
                            :input-id="`policy-kind-${condition.id}`"
                            :aria-label="t('lab.numberedCondition', { n: index + 1 })"
                            :options="kinds"
                            option-label="label"
                            option-value="value"
                            class="w-full"
                            @update:model-value="condition.value = ''"
                          />
                        </div>
                        <IconButton
                          v-if="conditions.length > 1"
                          action="delete"
                          :label="t('lab.removeCondition', { n: index + 1 })"
                          @click="conditions.splice(index, 1)"
                        />
                      </div>
                      <Textarea
                        v-model="condition.value"
                        :rows="3"
                        :label="t('lab.matchValues', { n: index + 1 })"
                        :placeholder="
                          condition.kind === 'ip_cidr'
                            ? '192.0.2.0/24'
                            : condition.kind === 'rule_set'
                              ? 'sea-rulesets-proxy'
                              : 'example.com'
                        "
                        :error="attempted ? conditionError(condition) : ''"
                        :hint="t('lab.oneValuePerLineOrSeparateWithCommasMatchesAny')"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      @click="conditions.push({ id: ++sequence, kind: 'domain_suffix', value: '' })"
                    >
                      <PlusIcon
                        class="h-4 w-4"
                        aria-hidden="true"
                      />
                      {{ t('lab.addCondition') }}
                    </Button>
                  </div>
                  <div>
                    <label
                      for="policy-outbound"
                      class="mb-2 block text-sm font-semibold"
                    >
                      {{ t('lab.2RouteTrafficThrough') }}
                    </label>
                    <Select
                      v-model="outbound"
                      input-id="policy-outbound"
                      :aria-label="t('lab.trafficOutbound')"
                      :options="['Auto-select', 'Direct', 'Claude', 'Japan relay']"
                      filter
                      class="w-full"
                    />
                  </div>
                  <div class="space-y-3">
                    <label
                      for="policy-dns"
                      class="block text-sm font-semibold"
                    >
                      {{ t('lab.3ResolveDnsWith') }}
                    </label>
                    <Select
                      ref="dnsSelect"
                      :model-value="effectiveDNS"
                      input-id="policy-dns"
                      :aria-label="t('lab.3ResolveDnsWith')"
                      :options="profiles"
                      option-label="label"
                      option-value="value"
                      :disabled="hasIP"
                      filter
                      :filter-placeholder="t('lab.searchDnsServersOrGroups')"
                      :filter-fields="['label', 'servers']"
                      reset-filter-on-hide
                      filter-input-id="policy-dns-search"
                      :filter-input-label="t('lab.searchDnsServersOrGroups')"
                      :filter-keydown="dnsSearchKeydown"
                      class="w-full"
                      @filter="dnsSearch = $event.value"
                      @hide="dnsSearch = ''"
                      @update:model-value="dns = $event"
                    >
                      <template #emptyfilter>
                        <span class="text-sm text-text-secondary">
                          {{ t('lab.noMatchingDnsServersOrGroups') }}
                        </span>
                      </template>
                      <template #footer>
                        <div class="border-t border-border p-2">
                          <button
                            id="dns-create-option"
                            type="button"
                            @keydown="dnsCreateKeydown"
                            class="flex min-h-10 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm font-medium text-primary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary"
                            @click="createFromDNSSearch"
                          >
                            <PlusIcon
                              class="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span class="min-w-0 break-words">
                              {{
                                dnsSearch.trim()
                                  ? t('lab.createNamedGroup', { name: dnsSearch.trim() })
                                  : t('lab.createDnsGroup2')
                              }}
                            </span>
                          </button>
                        </div>
                      </template>
                    </Select>
                    <div class="flex flex-wrap gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-controls="policy-create-dns-group"
                        :aria-expanded="groupPopoverOpen"
                        @click="showGroupPopover"
                      >
                        <PlusIcon
                          class="h-4 w-4"
                          aria-hidden="true"
                        />
                        {{ t('lab.createDnsGroup') }}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        @click="emit('manageGroups')"
                      >
                        {{ t('lab.manageDnsGroups') }}
                      </Button>
                    </div>
                    <p
                      v-if="!groups.length"
                      class="text-xs text-text-secondary"
                    >
                      {{ t('lab.adoptOrCreateAResolverGroupAboveToUseIt') }}
                    </p>
                    <p
                      v-if="hasIP"
                      class="rounded-control border border-border bg-bg-tertiary p-3 text-sm"
                      role="note"
                    >
                      {{ t('lab.ipAddressesAreKnownAfterResolutionThisPreviewKeepsDns') }}
                    </p>
                    <template v-else-if="effectiveDNS !== 'unchanged'">
                      <p class="text-xs text-text-secondary">
                        {{ profile.servers.join(' + ') }} · {{ profile.timeout }}
                        {{ t('lab.perQuery') }}
                      </p>
                      <label
                        for="policy-fallback"
                        class="block text-xs font-medium"
                      >
                        {{ t('lab.ifDnsResolutionFails') }}
                      </label>
                      <Select
                        v-model="fallback"
                        input-id="policy-fallback"
                        :aria-label="t('lab.ifDnsResolutionFails')"
                        :options="[
                          { label: t('lab.stopWithinThisDnsProfile'), value: 'strict' },
                          { label: t('lab.allowExistingDnsFallback'), value: 'general' },
                        ]"
                        option-label="label"
                        option-value="value"
                        class="w-full"
                      />
                      <p
                        v-if="fallback === 'general'"
                        class="text-sm text-text-secondary"
                        role="note"
                      >
                        {{ t('lab.existingFallbackMaySendThisDomainToResolversOutsideThe') }}
                      </p>
                    </template>
                  </div>
                </div>
                <TrafficPolicyOutcome
                  v-model="previewView"
                  :saving="saving"
                  :match-text="matchText"
                  :outbound="outbound"
                  :profile="profile"
                  :effective-dns="effectiveDNS"
                  :fallback="fallback"
                  :configuration-json="configurationJSON"
                />
              </fieldset>

              <div
                class="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4"
              >
                <span class="text-xs text-text-secondary">
                  {{ t('lab.previewOnlyNoConfigurationIsWritten') }}
                </span>
                <div class="flex gap-2">
                  <Button
                    variant="secondary"
                    @click="close"
                  >
                    {{ t('lab.cancel') }}
                  </Button>
                  <Button
                    type="submit"
                    :disabled="saving"
                  >
                    {{ saving ? t('lab.adding') : t('lab.addToPreview') }}
                    <ArrowRightIcon
                      class="h-4 w-4"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </Transition>
      <div
        v-if="!saved.length && !open"
        class="border-t border-border px-4 py-8 text-center"
      >
        <ArrowsRightLeftIcon
          class="mx-auto h-6 w-6 text-text-secondary"
          aria-hidden="true"
        />
        <p class="mt-3 text-sm font-medium">{{ t('lab.noSamplePoliciesYet') }}</p>
        <p class="mt-1 text-xs text-text-secondary">
          {{ t('lab.addOneToTryTheCombinedTrafficAndDnsWorkflow') }}
        </p>
      </div>
      <div
        v-for="policy in saved"
        :key="policy.id"
        class="flex items-center gap-3 border-t border-border p-4"
      >
        <CheckCircleIcon
          class="h-5 w-5 shrink-0 text-success"
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1">
          <p class="break-words text-sm font-medium">{{ policy.match }}</p>
          <p class="mt-1 text-xs text-text-secondary">{{ policy.outbound }} → {{ policy.dns }}</p>
          <details class="mt-2 text-xs">
            <summary class="cursor-pointer text-primary">
              {{ t('lab.viewSavedConfiguration') }}
            </summary>
            <pre
              class="mt-2 max-h-80 overflow-auto rounded-control border border-border bg-bg-tertiary p-3"
              >{{ policy.config }}</pre
            >
          </details>
        </div>
        <IconButton
          action="delete"
          :label="t('lab.removeSamplePolicy')"
          @click="
            () => {
              saved = saved.filter((p) => p.id !== policy.id)
              feedback = t('lab.samplePolicyRemoved')
            }
          "
        />
      </div>
    </Card>
    <Popover
      id="policy-create-dns-group"
      ref="groupPopover"
      :aria-label="t('lab.createDnsGroup')"
      panel-class="w-[28rem]"
      @show="groupPopoverOpen = true"
      @hide="groupPopoverHidden"
    >
      <DNSGroupForm
        :key="newGroup.id"
        :initial="newGroup"
        :groups="groups"
        :servers="previewDNSServers"
        :policy-context="{
          conditions,
          mode: mode as 'and' | 'or',
          outbound,
          tagPrefix: responsePrefix,
        }"
        :policy-match-valid="!hasIP && !conditions.some(conditionError)"
        compact
        @save="saveQuickGroup"
        @cancel="groupPopover?.hide()"
      />
    </Popover>
    <p
      class="min-h-5 text-sm text-text-secondary"
      role="status"
    >
      {{ feedback }}
    </p>
  </section>
</template>

<style scoped src="./traffic-policy-preview.css"></style>
