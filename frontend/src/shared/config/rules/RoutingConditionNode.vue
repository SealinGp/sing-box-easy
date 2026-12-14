<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ProxyLink from '../../ui/ProxyLink.vue'
import { RouterLink } from 'vue-router'
import FieldHelp from '../../ui/FieldHelp.vue'
import type { RoutingCondition } from './routeRulePresentation'
import { humanizeFieldName } from '../fieldLabels'
import { FOCUS_PAGES, focusLink } from '../../focusTarget'

const props = withDefaults(
  defineProps<{
    node: RoutingCondition
    compact?: boolean
    full?: boolean
    labelPrefix?: string
  }>(),
  { labelPrefix: 'route.rules.fields' },
)
const { t, te } = useI18n()
const field = computed(() => (props.node.kind === 'field' ? props.node : null))
const group = computed(() => (props.node.kind === 'group' ? props.node : null))
const values = computed(() => {
  const value = field.value?.value
  if (typeof value === 'boolean') return [String(value)]
  return (Array.isArray(value) ? value : [value]).map((item) =>
    typeof item === 'object' ? JSON.stringify(item) : String(item),
  )
})
const label = computed(() => {
  const key = field.value?.key ?? ''
  const path = `${props.labelPrefix}.${key}`
  return (te(path) ? t(path) : humanizeFieldName(key)).replace(/[:：]\s*$/, '')
})
const positiveFlag = computed(() => field.value?.value === true)
const operator = computed(() => {
  if (!values.value.length) return ''
  if (field.value?.key === 'rule_set') return t('route.rules.sentence.matches')
  return t(values.value.length > 1 ? 'route.rules.sentence.isAny' : 'route.rules.sentence.is')
})
const groupedValues = computed(() => values.value.length > 1 || field.value?.key === 'rule_set')
const connector = computed(() =>
  group.value?.mode === 'configured'
    ? ' · '
    : t(group.value?.mode === 'or' ? 'route.rules.sentence.or' : 'route.rules.sentence.and'),
)
const groupLabel = computed(() =>
  t(
    `route.rules.sentence.${
      {
        and: 'all',
        or: 'any',
        not: 'not',
        configured: 'configured',
      }[group.value?.mode ?? 'and']
    }`,
  ),
)
</script>

<template>
  <span
    v-if="compact"
    class="routing-expression"
  >
    <template v-if="group">
      <span
        v-if="group.mode === 'not'"
        class="font-medium text-text-secondary"
      >
        {{ t('managed.logic.not') }}
      </span>
      <template v-if="!group.children.length">{{ t('route.rules.sentence.remaining') }}</template>
      <template v-else>
        <span
          v-if="group.children.length > 1 || group.mode === 'not'"
          class="text-text-secondary"
        >
          (
        </span>
        <template
          v-for="(child, index) in group.children"
          :key="index"
        >
          <span
            v-if="index"
            class="mx-1 text-xs font-medium text-primary-600 dark:text-primary-400"
          >
            {{ group.mode === 'configured' ? ' · ' : t('managed.logic.' + group.mode) }}
          </span>
          <RoutingConditionNode
            :node="child"
            :label-prefix="labelPrefix"
            :full="full"
            compact
          />
        </template>
        <span
          v-if="group.children.length > 1 || group.mode === 'not'"
          class="text-text-secondary"
        >
          )
        </span>
      </template>
    </template>
    <template v-else-if="field">
      <span class="text-text-secondary">{{ label }}</span>
      <template v-if="!positiveFlag">
        <span class="mx-1 text-text-secondary">
          {{ values.length > 1 || field.key === 'rule_set' ? '∈' : '=' }}
        </span>
        <span
          v-for="(value, index) in full ? values : values.slice(0, 2)"
          :key="index"
          class="me-1 inline-block max-w-full break-all rounded bg-bg-tertiary px-1 font-medium text-text-primary"
        >
          <RouterLink
            v-if="full && field.key === 'rule_set'"
            :to="focusLink(FOCUS_PAGES.ruleSets, value)"
            class="text-primary underline"
          >
            {{ value }}
          </RouterLink>
          <ProxyLink
            v-else-if="full && field.key === 'outbound' && value !== 'any'"
            :tag="value"
          />
          <template v-else>{{ value }}</template>
        </span>
        <span
          v-if="!full && values.length > 2"
          class="text-text-secondary"
        >
          +{{ values.length - 2 }}
        </span>
      </template>
    </template>
  </span>
  <div
    v-else-if="group"
    class="min-w-0"
  >
    <p
      v-if="!group.children.length"
      class="text-sm text-text-secondary"
    >
      {{ t('route.rules.sentence.remaining') }}
    </p>
    <div
      v-else
      class="overflow-hidden rounded-control border border-border"
      :class="{ 'border-dashed': group.mode === 'not' }"
    >
      <div
        class="flex items-center gap-1 bg-bg-tertiary px-3 py-1.5 text-xs font-medium text-text-secondary"
      >
        {{ groupLabel }}
        <code
          v-if="group.mode === 'and' || group.mode === 'or'"
          class="ml-1 text-[10px] font-normal"
        >
          {{ group.mode.toUpperCase() }}
        </code>
        <FieldHelp
          v-if="group.mode === 'configured'"
          :label="groupLabel"
          :text="t('route.rules.sentence.ruleSetCombination')"
        />
      </div>
      <div class="space-y-1.5 p-3">
        <template
          v-for="(child, index) in group.children"
          :key="index"
        >
          <p
            v-if="index"
            class="text-[11px] font-medium text-text-secondary"
          >
            {{ connector }}
          </p>
          <RoutingConditionNode
            :node="child"
            :label-prefix="labelPrefix"
          />
        </template>
      </div>
    </div>
  </div>
  <div
    v-else-if="field"
    class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-relaxed"
  >
    <span class="text-text-secondary">{{ label }}</span>
    <code class="text-[11px] font-medium text-text-secondary">{{ operator }}</code>
    <span
      v-if="groupedValues"
      class="text-text-secondary"
    >
      (
    </span>
    <template
      v-for="(value, index) in values"
      :key="index"
    >
      <span
        v-if="index"
        class="text-text-secondary"
      >
        ,
      </span>
      <RouterLink
        v-if="field.key === 'rule_set'"
        :to="focusLink(FOCUS_PAGES.ruleSets, value)"
        class="break-all text-primary-600 underline focus-visible:outline-2 focus-visible:outline-primary-500 dark:text-primary-400"
      >
        {{ value }}
      </RouterLink>
      <ProxyLink
        v-else-if="field.key === 'outbound' && value !== 'any'"
        :tag="value"
        class="break-all"
      />
      <span
        v-else
        class="break-all font-medium text-text-primary"
      >
        {{ value }}
      </span>
    </template>
    <span
      v-if="groupedValues"
      class="text-text-secondary"
    >
      )
    </span>
  </div>
</template>
