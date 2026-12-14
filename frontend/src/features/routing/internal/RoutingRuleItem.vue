<script setup lang="ts">
import IconButton from '../../../shared/ui/IconButton.vue'

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRightIcon } from '@heroicons/vue/24/outline'
import type { RouteRule } from '../../../shared/config/routeConfig'
import PopConfirm from '../../../shared/ui/PopConfirm.vue'
import RuleListRow from '../../../shared/config/rules/RuleListRow.vue'
import ListField from '../../../shared/ui/ListField.vue'
import RoutingRuleConditions from './RoutingRuleConditions.vue'
import { RouterLink } from 'vue-router'
import { FOCUS_PAGES, focusLink } from '../../../shared/focusTarget'
import {
  routeConditionTree,
  routeRuleOutcome,
} from '../../../shared/config/rules/routeRulePresentation'
import { actionOf, resolveRouteRuleActionFields } from '../../../schemas/routeRuleActionFields'
import { isFieldFilled } from '../../../schemas/optionSchema'
import { humanizeFieldName } from '../../../shared/config/fieldLabels'

interface Props {
  owner?: import('../../../shared/config/rules/ownership').RuleOwner
  rule: RouteRule
  index: number
  /** Reorder mode: show the drag handle, hide edit/delete. */
  reorderable?: boolean
  /**
   * Drag handlers for the row and for its handle, from `useDragReorder`. They
   * arrive as attribute bags rather than as emits so the mechanics live in one
   * place — the DNS rules table binds the same two objects to a `<tr>`.
   */
  rowAttrs?: Record<string, unknown>
  handleAttrs?: Record<string, unknown>
}

interface Emits {
  (e: 'edit', index: number, rule: RouteRule): void
  (e: 'delete', index: number): void
}

const props = withDefaults(defineProps<Props>(), {
  reorderable: false,
  rowAttrs: () => ({}),
  handleAttrs: () => ({}),
})
const emit = defineEmits<Emits>()

const { t, te } = useI18n()

function handleEdit() {
  emit('edit', props.index, props.rule)
}

function handleDelete() {
  emit('delete', props.index)
}

// Defensive renderers for the delete-confirmation summary below. sing-box can
// return a scalar ("inbound": "dns-in") or an array (["dns-in"]);
// RoutingRules.vue normalizes at the boundary, but these keep the item safe if
// any caller forgets.
function formatList(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (Array.isArray(v)) return v.join(', ')
  return String(v)
}

function hasValue(v: unknown): boolean {
  if (v === undefined || v === null) return false
  if (Array.isArray(v)) return v.length > 0
  if (typeof v === 'string') return v.length > 0
  return true
}

/* ── Fields ─────────────────────────────────────────────────────────────────
 *
 * The row reads in the SAME ORDER as the flow preview inside the edit dialog:
 * every filled condition first, then what the rule does about them. The old
 * markup led with `action` + `outbound`, which is the order sing-box evaluates
 * a rule in reversed — matchers are tested first and the action only applies
 * once they all pass, and a list that opens with the outcome makes the two
 * halves of a rule read backwards between the list and the dialog.
 *
 * It is also derived from the same inventory the preview walks, rather than the
 * thirteen hand-listed fields it used to carry. Those thirteen covered 11 of
 * the 37 matchers and 2 of the ~45 action fields, so a rule matching on
 * `ip_cidr` (which this repo's own init wizard emits) or `source_ip_cidr`
 * displayed as if it had no conditions at all.
 */

/** Boolean matchers carry their statement in the label — see RuleFlowPreview. */
const BOOLEAN_MARK = '✓'

interface DisplayField {
  key: string
  label: string
  value: string
}

/**
 * `route.rules.fields.*`, humanized from the JSON key when untranslated — the
 * same resolution the schema-driven form and the flow preview use.
 *
 * The trailing colon is normalized on rather than baked into the locale,
 * because most of these labels are shared with the form, where a colon would be
 * wrong.
 */
function fieldLabel(key: string, labelKey = `route.rules.fields.${key}`): string {
  const raw = te(labelKey) ? t(labelKey) : humanizeFieldName(key)
  return `${raw.replace(/[:：]\s*$/, '')}:`
}

function displayValue(value: unknown): string {
  return typeof value === 'boolean' ? BOOLEAN_MARK : formatList(value)
}

const record = computed(() => props.rule as Record<string, unknown>)

/**
 * THEN — the fields the effective action owns, filled ones only.
 *
 * `actionOf` supplies the "route" default for a rule that omitted `action`, so
 * its `outbound` is still listed.
 */
const outcomeFields = computed<DisplayField[]>(() =>
  resolveRouteRuleActionFields(actionOf(record.value))
    .filter((field) => isFieldFilled(record.value[field.key]))
    .map((field) => ({
      key: field.key,
      label: fieldLabel(field.key, field.labelKey),
      value: displayValue(record.value[field.key]),
    })),
)

const outcome = computed(() => routeRuleOutcome(record.value, t))
const action = computed(() => actionOf(record.value))
const continues = computed(() => ['sniff', 'resolve', 'route-options'].includes(action.value))
const options = computed(() => outcomeFields.value.filter((field) => field.key !== 'outbound'))

/*
 * A routing rule has no user-assigned name, so the delete confirmation would
 * otherwise say only "delete this rule?" with nothing to check it against.
 * Build a short identity from the rule's most distinctive matcher plus its
 * destination — e.g. `#2 · rule_set: geosite-cn → direct`.
 *
 * Order matters: the earlier keys are the ones a human actually recognises a
 * rule by, so the first one present wins.
 */
const IDENTIFYING_MATCHERS = [
  'rule_set',
  'geosite',
  'geoip',
  'domain',
  'domain_suffix',
  'domain_keyword',
  'domain_regex',
  'ip_cidr',
  'source_ip_cidr',
  'source_mac_address',
  'source_hostname',
  'port',
  'source_port',
  'protocol',
  'network',
  'inbound',
] as const

// Keeps the summary to roughly two lines in the popover. The destination is
// appended after this, and it must survive the clip — it is the half of the
// summary that says what the rule actually does.
const MAX_MATCHER_CHARS = 24

const ruleSummary = computed(() => {
  const rule = record.value
  // `action` defaults to "route" when omitted — mirror that here so a rule
  // without an explicit action still reads sensibly.
  const destination = props.rule.outbound || props.rule.action || 'route'
  const position = `#${props.index + 1}`

  for (const key of IDENTIFYING_MATCHERS) {
    if (!hasValue(rule[key])) continue
    const rendered = formatList(rule[key])
    const clipped =
      rendered.length > MAX_MATCHER_CHARS ? `${rendered.slice(0, MAX_MATCHER_CHARS)}…` : rendered
    return `${position} · ${key}: ${clipped} → ${destination}`
  }

  // A rule with no matchers at all still needs to be distinguishable.
  return `${position} · → ${destination}`
})
</script>

<template>
  <RuleListRow
    v-bind="rowAttrs"
    :index="index"
    :owner="owner"
    :node="routeConditionTree(record)"
    label-prefix="route.rules.fields"
    :result="outcome"
    :outbound="action === 'route' ? rule.outbound : undefined"
    :result-note="continues ? $t('route.rules.sentence.continue') : undefined"
    :handle="reorderable ? handleAttrs : undefined"
  >
    <div class="space-y-2">
      <RoutingRuleConditions :rule="record" />
      <div class="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-text-primary">
        <ArrowRightIcon
          class="h-3.5 w-3.5 shrink-0 text-text-secondary"
          aria-hidden="true"
        />
        <RouterLink
          v-if="action === 'route' && rule.outbound"
          :to="focusLink(FOCUS_PAGES.proxies, rule.outbound)"
          class="break-all rounded-control text-primary-600 underline focus-visible:outline-2 focus-visible:outline-primary-500 dark:text-primary-400"
        >
          {{ $t('route.rules.sentence.via') }} {{ rule.outbound }}
        </RouterLink>
        <span
          v-else
          class="break-all"
        >
          {{ outcome }}
        </span>
      </div>
      <div
        v-if="options.length"
        class="space-y-1 text-xs"
      >
        <p class="font-medium text-text-secondary">
          {{ $t('route.rules.sentence.options', { count: options.length }) }}
        </p>
        <div class="space-y-1 break-all">
          <ListField
            v-for="field in options"
            :key="field.key"
            :label="field.label"
            :value="field.value"
          />
        </div>
      </div>
      <p class="text-[11px] text-text-secondary">
        {{ $t(continues ? 'route.rules.sentence.continue' : 'route.rules.sentence.stop') }}
      </p>
    </div>
    <template #actions>
      <IconButton
        action="edit"
        @click="handleEdit"
      />
      <PopConfirm
        v-if="!owner"
        :message="$t('route.rules.confirm.delete')"
        :target="ruleSummary"
        :confirm-label="$t('common.delete')"
        tone="danger"
        align="right"
        @confirm="handleDelete"
      />
    </template>
  </RuleListRow>
</template>
