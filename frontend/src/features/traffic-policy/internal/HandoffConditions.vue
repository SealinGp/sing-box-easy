<script setup lang="ts">
import { computed } from 'vue'
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
import { useI18n } from 'vue-i18n'
import { withRuleSet, type PolicyHandoff } from '../policyHandoff'
const props = defineProps<{ handoff: PolicyHandoff }>()
const { t } = useI18n()
const rows = computed(() => withRuleSet(props.handoff))
const original = computed(() => props.handoff.original)
const choose = computed(() => original.value?.mode === 'and')
const hasSpace = computed(() =>
  original.value?.conditions.some((c) => c.kind === 'rule_set' && c.values.length < 1000),
)
const labels: Record<string, string> = {
  rule_set: 'lab.ruleSet',
  domain: 'lab.exactDomain',
  domain_suffix: 'lab.domainSuffix',
  ip_cidr: 'lab.ipRange',
}
</script>
<template>
  <div class="space-y-3 text-sm">
    <p
      v-if="original"
      class="font-medium"
    >
      {{ t('managed.guide.addTo', { name: original.name }) }}
    </p>
    <p class="text-xs text-text-secondary">
      {{ t(choose ? 'managed.guide.and' : 'lab.matchAnyRowOr') }}
    </p>
    <div
      v-for="(condition, i) in rows"
      :key="i"
      class="space-y-2 rounded-control border border-border p-3"
    >
      <div class="flex flex-wrap items-center gap-2">
        <strong>{{ t(labels[condition.kind]!) }}</strong>
        <span
          v-for="value in condition.values"
          :key="value"
          class="max-w-full break-all rounded px-2 py-1 text-xs"
          :class="
            condition.kind === 'rule_set' && value === handoff.tag
              ? 'bg-primary/10 font-semibold text-primary'
              : 'bg-bg-tertiary'
          "
        >
          {{ condition.kind === 'rule_set' && value === handoff.tag ? '+ ' : '' }}{{ value }}
        </span>
      </div>
      <label
        v-if="
          choose &&
          original?.conditions[i]?.kind === 'rule_set' &&
          original.conditions[i]!.values.length < 1000
        "
        class="flex cursor-pointer items-center gap-2"
      >
        <input
          v-model="handoff.row"
          type="radio"
          name="target-row"
          :value="i"
        />
        {{ t('managed.guide.thisRow', { tag: handoff.tag }) }}
      </label>
    </div>
    <label
      v-if="choose && !hasSpace"
      class="flex cursor-pointer items-center gap-2"
    >
      <input
        v-model="handoff.row"
        type="radio"
        name="target-row"
        :value="-1"
      />
      {{ t('managed.guide.extraRow', { tag: handoff.tag }) }}
    </label>
    <p
      v-if="original"
      class="break-words"
    >
      {{ t('lab.outbound') }} →
      <ProxyLink :tag="original.outbound" />
    </p>
  </div>
</template>
