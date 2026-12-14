<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { ContextPanel } from '../../../shared/ui/volt'
import Button from '../../../shared/ui/Button.vue'
import Input from '../../../shared/ui/Input.vue'
import { readLocalRuleFile } from '../../../shared/config/localRuleFile'
import { useConfigCatalog } from '../../../shared/config/catalog'
import { dnsService } from '../client'
import DNSCacheAction from './DNSCacheAction.vue'
import { answersDiffer, ruleExamples, type VerificationRow } from './verification'
const props = defineProps<{ rules: readonly unknown[]; admin: boolean; position: number }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const listId = useId()
const catalog = useConfigCatalog()
const examples = ruleExamples(props.rules)
const suggestions = ref(examples.domains)
const domain = ref(examples.domains[0] ?? '')
const visibleSuggestions = computed(() => {
  const needle = domain.value.toLowerCase()
  return suggestions.value.filter((name) => name.toLowerCase().includes(needle)).slice(0, 100)
})
const busy = ref(false),
  error = ref(''),
  sourceError = ref('')
const rows = ref<VerificationRow[]>([])
const differs = computed(() => rows.value.some(answersDiffer))
const ipv6TTL = computed(() => {
  const row = rows.value.find((row) => row.type === 'AAAA')
  if (
    row?.core.result?.status !== 0 ||
    row.core.result.answers.some((a) => a.type === 'AAAA') ||
    row.lan?.result?.status !== 0
  )
    return undefined
  const records = row.lan.result.answers.filter((a) => a.type === 'AAAA')
  return records.length
    ? records.reduce((ttl, a) => Math.min(ttl, a.ttl), records[0]!.ttl)
    : undefined
})
const layers = computed(() =>
  rows.value.some((row) => row.lan) ? (['core', 'lan'] as const) : (['core'] as const),
)
onMounted(async () => {
  try {
    await catalog.ensureRuleSets()
    const sets = catalog.ruleSets.value.filter((s) => examples.tags.includes(s.tag))
    const domains = new Set(examples.domains)
    for (const set of sets) {
      if (set.type === 'inline' && 'rules' in set && Array.isArray(set.rules)) {
        for (const item of ruleExamples(set.rules).domains) domains.add(item)
      }
      if (
        props.admin &&
        set.type === 'local' &&
        (set.format === 'source' || (!set.format && set.path?.endsWith('.json')))
      ) {
        try {
          const file = await readLocalRuleFile(set.tag)
          for (const item of ruleExamples(file.content.rules).domains) domains.add(item)
        } catch (e) {
          sourceError.value = String(e)
        }
      }
    }
    suggestions.value = [...domains]
    if (!domain.value) domain.value = suggestions.value[0] ?? ''
  } catch (e) {
    sourceError.value = String(e)
  }
})
async function verify() {
  if (busy.value || !domain.value.trim()) return
  busy.value = true
  rows.value = []
  error.value = ''
  try {
    rows.value = await dnsService.verify(domain.value.trim())
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
function edit(value: string | number) {
  domain.value = String(value)
  rows.value = []
  error.value = ''
}
const rcodes: Record<number, string> = {
  0: 'NOERROR',
  1: 'FORMERR',
  2: 'SERVFAIL',
  3: 'NXDOMAIN',
  4: 'NOTIMP',
  5: 'REFUSED',
}
</script>
<template>
  <ContextPanel
    :visible="true"
    modal
    :header="t('dns.verify.heading', { n: position })"
    class="w-full max-w-2xl"
    @update:visible="
      (open: boolean) => {
        if (!open) $emit('close')
      }
    "
  >
    <form
      class="space-y-3"
      @submit.prevent="verify"
    >
      <div class="flex flex-wrap items-end gap-2">
        <Input
          :model-value="domain"
          :label="t('dns.verify.domain')"
          placeholder="example.com"
          :list="listId"
          :disabled="busy"
          required
          field-size="compact"
          @update:model-value="edit"
        />
        <datalist :id="listId">
          <option
            v-for="name in visibleSuggestions"
            :key="name"
            :value="name"
          />
        </datalist>
        <Button
          type="submit"
          :loading="busy"
          :disabled="!domain.trim()"
        >
          {{ t('dns.verify.action') }}
        </Button>
      </div>
      <p
        v-if="sourceError"
        role="status"
        class="text-xs text-text-secondary"
      >
        {{ t('dns.verify.manual') }}
      </p>
      <p
        v-if="error"
        role="alert"
        class="text-sm text-danger"
      >
        {{ error }}
      </p>
    </form>
    <div
      v-if="rows.length"
      aria-live="polite"
      class="mt-4 space-y-3"
    >
      <div
        v-for="row in rows"
        :key="row.type"
        class="space-y-1"
      >
        <h3 class="text-sm font-semibold">
          {{ row.type }}
          <span
            v-if="answersDiffer(row)"
            class="text-warning"
          >
            {{ t('dns.verify.different') }}
          </span>
        </h3>
        <div class="grid gap-2 sm:grid-cols-2">
          <div
            v-for="layer in layers"
            :key="layer"
            class="min-w-0 rounded-control bg-bg-secondary p-2 text-xs"
          >
            <p class="font-semibold">{{ t('dns.verify.' + layer) }}</p>
            <p
              v-if="row[layer]?.error"
              class="break-words text-danger"
            >
              {{ row[layer]?.error }}
            </p>
            <template v-if="row[layer]?.result">
              <p>
                {{ rcodes[row[layer]!.result!.status] ?? row[layer]!.result!.status }}
                <span v-if="!row[layer]!.result!.answers.length">
                  · {{ t('dns.verify.empty') }}
                </span>
              </p>
              <ul>
                <li
                  v-for="(answer, i) in row[layer]!.result!.answers"
                  :key="i"
                  class="break-all"
                >
                  {{ answer.type }} {{ answer.data }} · TTL {{ answer.ttl }} s
                </li>
              </ul>
            </template>
          </div>
        </div>
      </div>
      <p
        v-if="ipv6TTL !== undefined"
        class="text-sm"
      >
        {{ t('dns.verify.ipv6TTL', { ttl: ipv6TTL }) }}
      </p>
      <DNSCacheAction
        v-if="admin && differs"
        target="dnsmasq"
        @flushed="verify"
      />
    </div>
  </ContextPanel>
</template>
