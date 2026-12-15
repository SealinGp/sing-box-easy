<script setup lang="ts">
import FieldHelp from '../../../shared/ui/FieldHelp.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dnsRuleOutcome } from '../../../shared/config/rules/dnsRulePresentation'
import type { ManagedSnapshot } from '../client'
import type { dnsFallback } from '../policyFallback'
const props = defineProps<{ snapshot: ManagedSnapshot; fallback: ReturnType<typeof dnsFallback> }>()
const { t } = useI18n()
const final = computed(() => props.snapshot.dns_default)
const terminal = computed(() =>
  ['stop', 'reject'].includes(props.fallback.steps.at(-1)?.outcome ?? ''),
)
</script>
<template>
  <section class="space-y-2 rounded-control border border-border bg-bg-tertiary p-4 text-sm">
    <h3 class="flex items-center gap-1 font-semibold">
      {{ t('managed.guide.current') }}
      <FieldHelp
        :label="t('managed.guide.current')"
        :text="t('managed.editing.fallback')"
      />
    </h3>
    <p
      v-if="terminal"
      class="text-sm font-medium text-warning"
    >
      {{ t('managed.guide.terminal') }}
    </p>
    <div
      v-for="step in fallback.steps"
      :key="step.index"
      class="space-y-1 break-words"
    >
      <p>
        #{{ step.index + 1 }} ·
        {{ step.servers.length > 1 ? t('managed.parallelQuery') : dnsRuleOutcome(step.rule, t) }}
      </p>
      <p
        v-for="server in step.servers"
        :key="server"
        class="text-xs"
      >
        {{ server }} → {{ snapshot.dns_paths?.[server] || t('managed.defaultDial') }}
      </p>
      <p
        v-if="step.outcome === 'continue' || step.outcome === 'reject'"
        class="text-xs"
      >
        {{ t('managed.guide.' + step.outcome) }}
      </p>
    </div>
    <div
      v-if="!terminal && final && final.source !== 'invalid'"
      class="break-words"
    >
      <p class="text-xs text-text-secondary">{{ t('managed.guide.' + final.source) }}</p>
      <p class="font-medium">
        {{ final.tag }} · {{ final.type.toUpperCase() }} →
        {{ final.detour || t('managed.defaultDial') }}
      </p>
    </div>
    <p
      v-if="!terminal"
      class="text-xs text-text-secondary"
    >
      {{ t('managed.guide.earlier') }}
    </p>
    <p
      v-if="!fallback.reliable"
      role="alert"
      class="text-xs text-danger"
    >
      {{ t('managed.guide.unknownFallback') }}
      <RouterLink
        class="underline"
        to="/dashboard/dns/settings"
      >
        {{ t('dns.tabs.settings') }}
      </RouterLink>
    </p>
  </section>
</template>
