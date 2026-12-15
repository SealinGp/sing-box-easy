<script setup lang="ts">
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
import FallbackSummary from './FallbackSummary.vue'
import HandoffDNS from './HandoffDNS.vue'
import HandoffConditions from './HandoffConditions.vue'
import type { PolicyHandoff } from '../policyHandoff'
import { dnsFallback } from '../policyFallback'
import { useWorkspaceDraft, useWorkspaceDirty } from '../../../shared/ui/workspaceContext'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button, Card, Input, Textarea, IconButton } from '../../../shared/ui'
import DNSConditionEditor from '../../../shared/config/forms/DNSConditionEditor.vue'
import { readDNSRuleDraft } from '../../../shared/config/dnsRuleDraft'
import RulePositionSelect from '../RulePositionSelect.vue'
import Select from '../../../shared/ui/volt/Select.vue'
import { ruleRows } from '../policyRuleRows'
import { matchValues } from '../trafficPolicyConfig'
import MultiSelect from '../../../shared/ui/volt/MultiSelect.vue'
import PolicyRuleSetSelect from '../PolicyRuleSetSelect.vue'
import ManagedPlanPreview from '../ManagedPlanPreview.vue'
import type { ManagedPolicy, ManagedSnapshot, ManagedPlan } from '../client'

const props = defineProps<{
  handoff?: PolicyHandoff
  snapshot: ManagedSnapshot
  busy: boolean
  error: string
  plan: ManagedPlan | null
}>()
const policy = defineModel<ManagedPolicy>({ required: true })
interface ConditionDraft {
  kind: string
  value: string
  drafts?: Record<string, string>
}
const conditions = defineModel<ConditionDraft[]>('conditions', { required: true })
const dnsChoice = defineModel<string>('dnsChoice', { required: true })
const dnsSearch = defineModel<string>('dnsSearch', { required: true })
defineEmits<{
  separate: []
  preview: []
  cancel: []
  apply: []
  back: []
  createGroup: [event: Event]
}>()
const { t } = useI18n()
const form = ref<HTMLFormElement>()
onMounted(() => {
  if (props.handoff) form.value?.scrollIntoView({ block: 'nearest' })
})
const dnsAnchor = ref<HTMLElement>()
const dnsSelect = ref<InstanceType<typeof Select>>()
defineExpose({ dnsAnchor, dnsSelect })
const groupOptions = computed(() => [
  ...(props.handoff ? [] : [{ id: 'unchanged', name: t('lab.leaveDnsUnchanged') }]),
  ...props.snapshot.groups,
  ...props.snapshot.servers.map((tag) => ({ id: 'server:' + tag, name: tag })),
])
const tags = computed(() => [
  ...new Set(
    conditions.value.filter((c) => c.kind === 'rule_set').flatMap((c) => matchValues(c.value)),
  ),
])
const customDraft = ref<ManagedPolicy['dns_match']>()
function toggleDNSMatch() {
  if (policy.value.dns_match) {
    customDraft.value = policy.value.dns_match
    policy.value.dns_match = undefined
  } else {
    policy.value.dns_match =
      customDraft.value ??
      readDNSRuleDraft({ rule_set: tags.value.filter((tag) => !ipTags.value.has(tag)) })
  }
}
const uncertainSets = computed(() =>
  tags.value.filter((tag) =>
    ['unknown', 'mixed', 'other'].includes(props.snapshot.set_kinds?.[tag] ?? 'unknown'),
  ),
)
const ipTags = computed(
  () => new Set([...(props.snapshot.ip_only_sets ?? []), ...(policy.value.route_only_sets ?? [])]),
)
const needsDNS = computed(() =>
  conditions.value.some(
    (c) =>
      c.kind !== 'ip_cidr' &&
      (c.kind !== 'rule_set' || matchValues(c.value).some((tag) => !ipTags.value.has(tag))),
  ),
)
function placement(section: 'dns' | 'route') {
  const all = props.snapshot[section === 'dns' ? 'dns_rules' : 'route_rules']
  const rows = ruleRows(all, props.snapshot.policies, section)
  let position = 0
  const options = rows
    .filter((row) => row.owner?.id !== policy.value.id)
    .map((row) => {
      const option = { value: position, rule: all[row.index]!, name: row.owner?.name }
      position += row.end - row.index
      return option
    })
  return { options, end: position }
}
const kinds = computed(() =>
  ['domain_suffix', 'domain', 'rule_set', 'ip_cidr'].map((value, i) => ({
    value,
    label: t(['lab.domainSuffix', 'lab.exactDomain', 'lab.ruleSet', 'lab.ipRange'][i]!),
  })),
)
function changeConditionKind(condition: ConditionDraft, kind: string) {
  condition.drafts = { ...condition.drafts, [condition.kind]: condition.value }
  condition.value = condition.drafts[kind] ?? ''
  condition.kind = kind
}
function dnsSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault()
    event.stopPropagation()
    document.getElementById('managed-dns-create')?.focus()
  }
}
function dnsCreateKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab' && event.shiftKey) {
    event.preventDefault()
    document.getElementById('managed-dns-search')?.focus()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    dnsSelect.value?.hide()
    dnsAnchor.value?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
  }
}
const showResolver = computed(() =>
  props.handoff ? props.handoff.decision === 'specific' : needsDNS.value || policy.value.dns_match,
)
const fallback = computed(() => dnsFallback(props.snapshot))
const earlyFallback = computed(() => {
  const p = props.plan?.command.policy
  return !!(
    props.handoff &&
    p?.dns_members?.length &&
    ['inherit', 'specific'].includes(props.handoff.decision) &&
    fallback.value.steps.some((s) => s.index < p.dns_index)
  )
})
useWorkspaceDirty(() => !!props.handoff)
useWorkspaceDraft(
  () => [policy.value, conditions.value, dnsChoice.value],
  () => policy.value.id || 'new',
)
</script>

<template>
  <Card class="scroll-mt-4">
    <div class="grid min-w-0 gap-5">
      <form
        ref="form"
        :data-policy-handoff="handoff?.tag"
        class="min-w-0 scroll-mt-4 space-y-5"
        :inert="busy"
        @submit.prevent="$emit('preview')"
      >
        <div class="grid gap-5 md:grid-cols-2">
          <div class="space-y-4">
            <Input
              v-if="!handoff?.original"
              v-model="policy.name"
              :label="t('managed.policyName')"
              required
            />
            <HandoffConditions
              v-if="handoff"
              :handoff="handoff"
            />
            <template v-else-if="!policy.dns_only">
              <Select
                v-model="policy.mode"
                :aria-label="t('lab.conditionLogic')"
                :options="[
                  { label: t('lab.matchAnyRowOr'), value: 'or' },
                  { label: t('lab.matchAllRowsAnd'), value: 'and' },
                ]"
                option-label="label"
                option-value="value"
                class="w-full"
              />
              <div
                v-for="(c, i) in conditions"
                :key="i"
                class="space-y-2 rounded-control border border-border p-3"
              >
                <div class="flex gap-2">
                  <Select
                    :model-value="c.kind"
                    @update:model-value="changeConditionKind(c, $event)"
                    :options="kinds"
                    option-label="label"
                    option-value="value"
                    :aria-label="t('lab.numberedCondition', { n: i + 1 })"
                    class="min-w-0 flex-1"
                  />
                  <IconButton
                    v-if="conditions.length > 1"
                    action="delete"
                    :label="t('lab.removeCondition', { n: i + 1 })"
                    @click="conditions.splice(i, 1)"
                  />
                </div>
                <PolicyRuleSetSelect
                  v-if="c.kind === 'rule_set'"
                  v-model="c.value"
                  :options="snapshot.rule_sets"
                  :label="t('lab.matchValues', { n: i + 1 })"
                />
                <Textarea
                  v-else
                  v-model="c.value"
                  :label="t('lab.matchValues', { n: i + 1 })"
                  :rows="3"
                  :hint="t('lab.oneValuePerLineOrSeparateWithCommasMatchesAny')"
                />
              </div>
              <Button
                variant="ghost"
                @click="conditions.push({ kind: 'domain_suffix', value: '' })"
              >
                {{ t('managed.addCondition') }}
              </Button>
            </template>
            <FallbackSummary
              v-if="handoff && handoff.decision !== 'ip'"
              :fallback="fallback"
              :snapshot="snapshot"
            />
            <div v-if="!handoff && policy.dns_match">
              <strong>{{ t('managed.dnsMatch') }}</strong>
              <DNSConditionEditor
                v-model="policy.dns_match"
                :rule-set-options="
                  snapshot.rule_sets
                    .filter((s) => !snapshot.ip_only_sets?.includes(s))
                    .map((value) => ({ value, label: value }))
                "
              />
            </div>
          </div>
          <div class="space-y-4">
            <label
              v-if="!policy.dns_only && !handoff?.original"
              class="block text-sm font-medium"
            >
              {{ t('lab.outbound') }}
              <Select
                v-model="policy.outbound"
                :options="snapshot.outbounds"
                :placeholder="t('managed.guide.chooseOutbound')"
                filter
                :aria-label="t('lab.outbound')"
                class="mt-2 w-full"
              />
            </label>
            <ProxyLink
              v-if="!handoff?.original && !policy.dns_only && policy.outbound"
              :tag="policy.outbound"
              class="block w-fit max-w-full break-words text-xs"
            >
              {{ t('proxies.openFocused', { name: policy.outbound }) }}
            </ProxyLink>
            <HandoffDNS
              v-if="handoff"
              :reliable="fallback.reliable"
              :snapshot="snapshot"
              :handoff="handoff"
              @separate="$emit('separate')"
            />
            <p
              v-if="tags.some((tag) => ipTags.has(tag))"
              class="text-xs text-text-secondary"
            >
              {{ t('managed.routeOnly') }} · {{ tags.filter((tag) => ipTags.has(tag)).join(', ') }}
            </p>
            <details
              v-if="
                !handoff &&
                !policy.dns_only &&
                (policy.dns_match ||
                  customDraft ||
                  tags.length ||
                  conditions.some((c) => c.kind === 'ip_cidr'))
              "
            >
              <summary class="cursor-pointer text-xs">{{ t('managed.customScope') }}</summary>
              <p
                v-if="uncertainSets.length"
                class="my-2 text-xs text-text-secondary"
              >
                {{ t('managed.checkScope') }} · {{ uncertainSets.join(', ') }}
              </p>
              <MultiSelect
                v-if="tags.some((tag) => !snapshot.ip_only_sets?.includes(tag))"
                v-model="policy.route_only_sets"
                :options="tags.filter((tag) => !snapshot.ip_only_sets?.includes(tag))"
                :aria-label="t('managed.routeOnly')"
                :placeholder="t('managed.routeOnly')"
                class="w-full"
              />
              <label
                v-if="!policy.dns_only"
                class="mt-2 flex gap-2"
              >
                <input
                  type="checkbox"
                  :checked="!!policy.dns_match"
                  @change="toggleDNSMatch"
                />
                {{ t('managed.dnsMatch') }}
              </label>
            </details>
            <div
              v-if="showResolver"
              ref="dnsAnchor"
            >
              <label class="mb-2 block text-sm font-medium">{{ t('managed.resolveWith') }}</label>
              <Select
                ref="dnsSelect"
                v-model="dnsChoice"
                filter-input-id="managed-dns-search"
                :filter-input-label="t('managed.searchGroups')"
                :filter-keydown="dnsSearchKeydown"
                :options="groupOptions"
                :placeholder="t('managed.guide.chooseResolver')"
                option-label="name"
                option-value="id"
                filter
                :aria-label="t('managed.resolveWith')"
                :filter-placeholder="t('managed.searchGroups')"
                class="w-full"
                @filter="dnsSearch = $event.value"
                @hide="dnsSearch = ''"
              >
                <template #footer>
                  <button
                    type="button"
                    id="managed-dns-create"
                    @keydown="dnsCreateKeydown"
                    class="w-full border-t border-border p-3 text-left text-sm text-primary"
                    @click="$emit('createGroup', $event)"
                  >
                    +
                    {{
                      dnsSearch.trim()
                        ? t('lab.createNamedGroup', {
                            name: dnsSearch.trim(),
                          })
                        : t('lab.createDnsGroup')
                    }}
                  </button>
                </template>
              </Select>
              <button
                type="button"
                class="mt-2 text-sm text-primary underline"
                @click="$emit('createGroup', $event)"
              >
                {{ t('lab.createDnsGroup') }}
              </button>
            </div>
            <div
              v-if="showResolver && policy.dns_server"
              class="space-y-3"
            >
              <Input
                v-model="policy.timeout"
                type="number"
                :min="1"
                :max="30"
                :label="t('lab.timeoutSeconds')"
              />
              <Select
                v-model="policy.fallback"
                :aria-label="t('lab.ifResolutionFails')"
                :options="[
                  {
                    label: t('lab.stopWithinThisProfile'),
                    value: 'strict',
                  },
                  {
                    label: t('lab.allowExistingDnsFallback'),
                    value: 'general',
                  },
                ]"
                option-label="label"
                option-value="value"
                class="w-full"
              />
            </div>

            <RulePositionSelect
              v-if="!policy.dns_only && !handoff?.original"
              v-model="policy.route_index"
              :placement="placement('route')"
              :label="t('managed.routeOrder')"
            />
            <RulePositionSelect
              v-if="showResolver && (policy.group_id || policy.dns_server)"
              v-model="policy.dns_index"
              :placement="placement('dns')"
              :label="t('managed.dnsOrder')"
            />
          </div>
        </div>
        <p
          v-if="error"
          role="alert"
          class="text-sm text-danger"
        >
          {{ error }}
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variant="ghost"
            :disabled="busy"
            @click="$emit('cancel')"
          >
            {{ t('lab.cancel') }}
          </Button>
          <Button
            type="submit"
            :loading="busy"
          >
            {{ t('managed.preview') }}
          </Button>
        </div>
      </form>
      <ManagedPlanPreview
        v-if="plan"
        :plan="plan"
        :handoff="handoff"
        :early-fallback="earlyFallback"
        :busy="busy"
        :error="error"
        @apply="$emit('apply')"
        @back="$emit('back')"
      />
    </div>
  </Card>
</template>
