<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import type { DNSRule } from '../../../shared/config/dns'
import RuleListRow from '../../../shared/config/rules/RuleListRow.vue'
import DNSResolverDetail from '../../../shared/config/rules/DNSResolverDetail.vue'
import ListField from '../../../shared/ui/ListField.vue'
import IconButton from '../../../shared/ui/IconButton.vue'
import StatusIndicator from '../../../shared/ui/StatusIndicator.vue'
import RoutingConditionNode from '../../../shared/config/rules/RoutingConditionNode.vue'
import { dnsConditionTree, dnsRuleOutcome } from '../../../shared/config/rules/dnsRulePresentation'
import {
  actionOf,
  isTerminalAction,
  resolveDNSRuleActionFields,
  RESPONSE_CONDITION_KEYS,
} from '../../../schemas/dnsRuleActionFields'
import { isFieldFilled } from '../../../schemas/optionSchema'
import { humanizeFieldName } from '../../../shared/config/fieldLabels'

const props = defineProps<{
  rule: DNSRule
  index: number
  reorderable: boolean
  orphan: boolean
  rowAttrs: Record<string, unknown>
  handleAttrs: Record<string, unknown>
}>()
defineEmits<{ edit: []; delete: [] }>()
const { t, te } = useI18n()

const record = computed(() => props.rule as Record<string, unknown>)
const condition = computed(() => dnsConditionTree(record.value))
const action = computed(() => actionOf(record.value))
const continues = computed(() => !isTerminalAction(action.value))
const outcome = computed(() => {
  const result = dnsRuleOutcome(record.value, t)
  if (action.value !== 'predefined') return result
  const answer = record.value.answer
  const answers = Array.isArray(answer) ? answer : answer ? [answer] : []
  return answers.length
    ? result +
        ' · ' +
        (answers.length === 1
          ? String(answers[0])
          : t('dns.rules.table.answerCount', { count: answers.length }))
    : result
})
const options = computed(() =>
  resolveDNSRuleActionFields(action.value)
    .filter(
      (field) =>
        !(field.key === 'server' && action.value === 'route') &&
        !RESPONSE_CONDITION_KEYS.includes(field.key) &&
        isFieldFilled(record.value[field.key]),
    )
    .map((field) => ({
      key: field.key,
      label: te(field.labelKey) ? t(field.labelKey) : humanizeFieldName(field.key),
      value:
        typeof record.value[field.key] === 'boolean'
          ? record.value[field.key]
            ? ''
            : t('managed.off')
          : typeof record.value[field.key] === 'object'
            ? JSON.stringify(record.value[field.key])
            : String(record.value[field.key]),
    })),
)
</script>

<template>
  <RuleListRow
    v-bind="rowAttrs"
    :index="index"
    :node="condition"
    label-prefix="dns.rules.form.fields"
    :result="outcome"
    :result-note="continues ? t('route.rules.sentence.continue') : undefined"
    :handle="reorderable ? handleAttrs : undefined"
  >
    <div class="space-y-2">
      <p class="text-xs">
        <RoutingConditionNode
          compact
          full
          :node="condition"
          label-prefix="dns.rules.form.fields"
        />
      </p>
      <DNSResolverDetail
        v-if="action === 'route' && rule.server"
        :tag="String(rule.server)"
      />
      <p
        v-else
        class="break-words text-xs"
      >
        {{ outcome }}
      </p>
      <div
        v-if="options.length"
        class="space-y-1 break-all text-xs"
      >
        <div
          v-for="field in options"
          :key="field.key"
        >
          <span v-if="!field.value">{{ field.label }}</span>
          <ListField
            v-else
            :label="field.label"
            :value="field.value"
          />
        </div>
      </div>
    </div>
    <template #extra-actions><slot name="extra-actions" /></template>
    <template #status>
      <StatusIndicator
        v-if="orphan"
        variant="danger"
        class="mt-2"
      >
        {{ t('dns.rules.parallel.orphan') }} · {{ t('dns.rules.parallel.orphanHint') }}
      </StatusIndicator>
    </template>
    <template #actions>
      <IconButton
        action="edit"
        @click="$emit('edit')"
      />
      <IconButton
        action="delete"
        @click="$emit('delete')"
      />
    </template>
  </RuleListRow>
</template>
