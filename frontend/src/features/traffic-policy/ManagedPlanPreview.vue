<script setup lang="ts">
import ProxyLink from '../../shared/ui/ProxyLink.vue'
import FallbackSummary from './internal/FallbackSummary.vue'
import { dnsFallback } from './policyFallback'
import { ruleDelta, technicalRules as serialized } from './policyReview'
import { earlierDNSRules } from './policyDnsOrder'
import { ref, computed } from 'vue'
import RoutingConditionNode from '../../shared/config/rules/RoutingConditionNode.vue'
import { dnsConditionTree } from '../../shared/config/rules/dnsRulePresentation'
import { routeConditionTree } from '../../shared/config/rules/routeRulePresentation'
import { useI18n } from 'vue-i18n'
import Button from '../../shared/ui/Button.vue'
import Dialog from '../../shared/ui/volt/Dialog.vue'
import MonacoDiffEditor from '../../shared/ui/MonacoDiffEditor.vue'
import type { PolicyHandoff } from './policyHandoff'
import type { ManagedPlan, ManagedSnapshot } from './client'

const props = defineProps<{
  handoff?: PolicyHandoff
  snapshot?: ManagedSnapshot
  uncertain?: boolean
  earlyFallback?: boolean
  plan: ManagedPlan
  busy: boolean
  error?: string
}>()
const emit = defineEmits<{ apply: []; back: [] }>()
const { t } = useI18n()
const overlaps = computed(() =>
  props.plan.command.policy
    ? earlierDNSRules(
        (props.plan.after.dns as { rules: Record<string, unknown>[] }).rules,
        props.plan.command.policy,
      )
    : [],
)
const technical = ref(false)
const deltas = computed(() =>
  (['route', 'dns'] as const).map((section) => ({ section, ...ruleDelta(props.plan, section) })),
)
const copyStatus = ref('')
async function copy() {
  try {
    await navigator.clipboard.writeText(serialized(props.plan.after))
    copyStatus.value = t('managed.ux.copied')
  } catch {
    copyStatus.value = t('managed.ux.copyFailed')
  }
}
const resolver = computed(() =>
  props.plan.command.policy?.dns_members
    ?.filter((r) => r.action === 'evaluate')
    .map((r) => r.server)
    .join(' + '),
)
</script>

<template>
  <Dialog
    :visible="true"
    modal
    class="w-full max-w-6xl"
    :header="t('managed.diffTitle')"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="
      (value: boolean) => {
        if (!value && !busy) emit('back')
      }
    "
  >
    <section
      v-if="handoff && plan.command.policy"
      class="space-y-2 rounded-control bg-bg-tertiary p-4 text-sm break-words"
    >
      <h3 class="text-xs font-medium text-text-secondary">{{ t('managed.ux.added') }}</h3>
      <strong class="block text-base">{{ handoff.tag }} → {{ plan.command.policy.name }}</strong>
      <p>
        {{ t('lab.outbound') }} ·
        <ProxyLink :tag="plan.command.policy.outbound" />
      </p>
      <p>
        DNS · {{ t('managed.guide.result.' + handoff.decision) }}
        <strong v-if="['specific', 'inherit'].includes(handoff.decision)">· {{ resolver }}</strong>
      </p>
      <p v-if="handoff.decision === 'fallback'">{{ t('managed.ux.noDNS') }}</p>
      <p
        v-if="handoff.original && ['ip', 'fallback'].includes(handoff.decision)"
        class="text-success"
      >
        {{ t('managed.ux.unchanged') }}
      </p>
      <p
        v-if="handoff.original?.mode === 'and' && handoff.row === -1"
        class="font-medium text-warning"
      >
        {{ t('managed.ux.narrow') }}
      </p>
      <details v-if="snapshot && handoff.decision === 'fallback'">
        <summary class="cursor-pointer text-primary">{{ t('managed.ux.path') }}</summary>
        <FallbackSummary
          :snapshot="snapshot"
          :fallback="dnsFallback(snapshot)"
        />
      </details>
      <p
        v-if="earlyFallback"
        role="alert"
        class="font-medium text-danger"
      >
        {{ t('managed.guide.priority') }}
      </p>
    </section>
    <p
      v-else
      class="mb-3 text-sm break-words"
    >
      {{ t('managed.affected') }} · {{ plan.affected.join(', ') || t('managed.metadataOnly') }}
    </p>
    <div
      v-if="!handoff"
      class="mt-3 flex flex-wrap gap-3 text-xs"
    >
      <template
        v-for="delta in deltas"
        :key="delta.section"
      >
        <p v-if="delta.added || delta.removed || delta.reordered">
          {{ t('managed.ux.' + delta.section) }} · {{ t('managed.ux.inserted') }}
          {{ delta.added }} · {{ t('managed.ux.removed') }} {{ delta.removed }}
          <span v-if="delta.reordered">
            {{ t(delta.section === 'dns' ? 'managed.dnsOrder' : 'managed.routeOrder') }}
          </span>
        </p>
      </template>
    </div>
    <details
      v-if="plan.command.policy"
      :open="!handoff"
      class="space-y-3 py-3 text-sm"
    >
      <summary class="cursor-pointer font-medium">{{ t('managed.ux.details') }}</summary>
      <div
        v-for="rule in plan.command.policy.route_members"
        :key="String(rule.outbound)"
      >
        <strong>
          {{ t('lab.outbound') }} →
          <ProxyLink
            v-if="typeof rule.outbound === 'string' && rule.outbound"
            :tag="rule.outbound"
          />
        </strong>
        <RoutingConditionNode
          :node="routeConditionTree(rule)"
          label-prefix="route.rules.fields"
        />
      </div>
      <div v-if="plan.command.policy.dns_members?.length">
        <strong>
          DNS →
          {{
            plan.command.policy.dns_members
              .filter((r) => r.action === 'evaluate')
              .map((r) => r.server)
              .join(' + ')
          }}
        </strong>
        <RoutingConditionNode
          :node="dnsConditionTree(plan.command.policy.dns_members[0]!)"
          label-prefix="dns.rules.form.fields"
        />
      </div>
    </details>
    <details
      v-if="overlaps.length"
      class="my-2 text-sm"
    >
      <summary>{{ t('managed.earlierDNS') }}</summary>
      <div
        v-for="entry in overlaps"
        :key="entry.index"
        class="border-t border-border py-1"
      >
        #{{ entry.index + 1 }} · {{ entry.rule.action || 'route' }} {{ entry.rule.server }}
        <RoutingConditionNode
          :node="dnsConditionTree(entry.rule)"
          label-prefix="dns.rules.form.fields"
        />
      </div>
    </details>
    <button
      type="button"
      class="text-xs text-primary underline"
      :aria-expanded="technical"
      @click="technical = !technical"
    >
      {{ t('managed.diffTitle') }} · JSON
    </button>
    <template v-if="technical">
      <Button
        size="sm"
        variant="ghost"
        @click="copy"
      >
        {{ t('managed.ux.copy') }}
      </Button>
      <span
        role="status"
        class="text-xs"
      >
        {{ copyStatus }}
      </span>
      <div class="flex justify-between gap-4 text-xs text-text-secondary">
        <span>{{ t('managed.before') }}</span>
        <span>{{ t('managed.after') }}</span>
      </div>
      <div class="mt-2 h-[60vh] min-h-[300px]">
        <MonacoDiffEditor
          :original="serialized(plan.before)"
          :modified="serialized(plan.after)"
        />
      </div>
    </template>
    <p class="mt-3 text-xs text-text-secondary">{{ t('managed.validation') }}</p>
    <p
      v-if="error"
      role="alert"
      class="mt-2 text-sm text-danger"
    >
      {{ error }}
    </p>
    <template #footer>
      <Button
        variant="ghost"
        :disabled="busy"
        @click="emit('back')"
      >
        {{ t('managed.back') }}
      </Button>
      <Button
        :loading="busy"
        @click="emit('apply')"
      >
        {{
          t(
            uncertain
              ? 'managed.ux.compare'
              : plan.config_changed === false
                ? 'managed.ux.saveMetadata'
                : 'managed.apply',
          )
        }}
      </Button>
    </template>
  </Dialog>
</template>
