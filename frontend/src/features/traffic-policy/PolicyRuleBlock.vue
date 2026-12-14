<script setup lang="ts">
import type { RuleRow } from '../../shared/config/rules/ownership'
import RoutingConditionNode from '../../shared/config/rules/RoutingConditionNode.vue'
import DNSResolverDetail from '../../shared/config/rules/DNSResolverDetail.vue'
import RuleListRow from '../../shared/config/rules/RuleListRow.vue'
import { dnsConditionTree, dnsRuleOutcome } from '../../shared/config/rules/dnsRulePresentation'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { trafficPolicyService, type ManagedPlan } from './client'
import ManagedPlanPreview from './ManagedPlanPreview.vue'
import Button from '../../shared/ui/Button.vue'

const emit = defineEmits<{ adopted: [] }>()
const { t } = useI18n()
const plan = ref<ManagedPlan | null>(null),
  error = ref(''),
  busy = ref(false)
const props = defineProps<{
  handle?: Record<string, unknown>
  row: RuleRow
  rules: Record<string, unknown>[]
}>()
const group = computed(() => props.row.end - props.row.index > 1 && props.row.servers.length > 0)
const members = computed(() => props.rules.slice(props.row.index, props.row.end))
const queries = computed(() => members.value.filter((rule) => rule.action === 'evaluate'))
const fallback = computed(() => {
  const last = members.value.at(-1)
  return last?.action === 'reject' ? dnsRuleOutcome(last, t) : t('route.rules.sentence.continue')
})
async function adopt(apply: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (apply && plan.value) {
      await trafficPolicyService.commit(plan.value.command)
      plan.value = null
      emit('adopted')
    } else {
      plan.value = await trafficPolicyService.plan({
        action: 'import_dns',
        source_dns: props.rules.slice(props.row.index, props.row.end),
        group: {
          id: '',
          name: props.row.servers.join(' + '),
          servers: props.row.servers,
          timeout: 3,
          fallback: 'general',
        },
      })
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <RuleListRow
    :index="row.index"
    :end="row.end"
    :node="dnsConditionTree(rules[row.index]!)"
    label-prefix="dns.rules.form.fields"
    :owner="row.owner"
    :handle="handle"
    :result="
      row.servers.length > 1
        ? t('managed.parallelVia', { servers: row.servers.join(' + ') })
        : group
          ? t('dns.rules.flow.then.route', { server: row.servers[0] })
          : dnsRuleOutcome(rules[row.index]!, t)
    "
  >
    <div class="space-y-2">
      <p class="text-xs">
        <RoutingConditionNode
          full
          compact
          :node="dnsConditionTree(rules[row.index]!)"
          label-prefix="dns.rules.form.fields"
        />
      </p>
      <div
        v-if="group"
        class="space-y-1 text-xs"
      >
        <p class="font-medium">
          {{ t(queries.length > 1 ? 'managed.parallelQuery' : 'managed.singleQuery') }}
        </p>
        <DNSResolverDetail
          v-for="query in queries"
          :key="String(query.tag)"
          :tag="String(query.server)"
          :timeout="query.timeout"
        />
        <p>{{ t('managed.firstDnsResponse') }}</p>
        <p>{{ t('managed.noDnsResponse', { action: fallback }) }}</p>
      </div>
      <DNSResolverDetail
        v-else-if="rules[row.index]?.server"
        :tag="String(rules[row.index]?.server)"
      />
      <p
        v-else
        class="text-xs"
      >
        {{ dnsRuleOutcome(rules[row.index]!, t) }}
      </p>
      <Button
        v-if="!row.owner && !handle"
        size="sm"
        variant="secondary"
        :disabled="busy"
        @click="adopt(false)"
      >
        {{ t('managed.importGroup') }}
      </Button>

      <details>
        <summary class="cursor-pointer text-xs text-text-secondary">
          {{ $t('managed.savedRules') }}
        </summary>
        <pre class="max-h-64 overflow-auto text-xs">{{
          JSON.stringify(rules.slice(row.index, row.end), null, 2)
        }}</pre>
      </details>
      <details v-if="error && !row.owner && !handle">
        <summary>{{ t('managed.nativeRules') }}</summary>
        <slot name="native" />
      </details>
    </div>
    <template #extra-actions><slot name="extra-actions" /></template>
    <template #status>
      <p
        v-if="error"
        role="alert"
        class="text-danger"
      >
        {{ error }}
      </p>
      <ManagedPlanPreview
        v-if="plan"
        :plan="plan"
        :busy="busy"
        :error="error"
        @back="plan = null"
        @apply="adopt(true)"
      />
    </template>
  </RuleListRow>
</template>
