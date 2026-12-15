<script setup lang="ts">
import ProxyLink from '../../shared/ui/ProxyLink.vue'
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
import type { ManagedPlan } from './client'

const props = defineProps<{
  handoff?: PolicyHandoff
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
const serialized = (value: unknown) => JSON.stringify(value, null, 2)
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
    <p class="mb-3 text-sm">
      {{ t('managed.affected') }} · {{ plan.affected.join(', ') || t('managed.metadataOnly') }}
    </p>
    <section
      v-if="handoff"
      class="space-y-1 rounded-control bg-bg-tertiary p-3 text-sm"
    >
      <strong class="break-words">
        {{ handoff.tag }} · {{ t('managed.guide.result.' + handoff.decision) }}
      </strong>
      <p v-if="handoff.original">
        {{ t('managed.guide.preserved', { name: handoff.original.name }) }}
      </p>
      <p
        v-if="earlyFallback"
        role="alert"
        class="font-medium text-danger"
      >
        {{ t('managed.guide.priority') }}
      </p>
    </section>
    <div
      v-if="plan.command.policy"
      class="space-y-3 py-3 text-sm"
    >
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
    </div>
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
        {{ t('managed.apply') }}
      </Button>
    </template>
  </Dialog>
</template>
