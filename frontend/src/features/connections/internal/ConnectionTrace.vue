<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Dialog } from '../../../shared/ui/volt'
import Button from '../../../shared/ui/Button.vue'
import Alert from '../../../shared/ui/Alert.vue'
import { useWorkspaceActive } from '../../../shared/ui/workspaceContext'
import { activation, sameRevisions } from '../../../shared/config/activation'
import { pendingLogSearch } from '../../../shared/runtime/logSearch'
import { focusLink, FOCUS_PAGES } from '../../../shared/focusTarget'
import RevisionSummary from '../../../shared/config/downloads/RevisionSummary.vue'
import { useConnectionContext } from '../context'
import { traceConnection } from '../client'
import type { ConnectionRow } from '../model'
import { traceRevisions, traceSteps, type TraceEvidence } from '../trace'

defineExpose({ open })
const { t, locale } = useI18n()
const { connectionChecks, resolvePolicy } = useConnectionContext()
const visible = ref(false)
const owner = shallowRef<{ id: string; name: string }>()
const active = useWorkspaceActive()
const current = computed(() =>
  result.value && sample.value
    ? traceRevisions(sample.value.start, result.value.revisions, activation.current.value)
    : undefined,
)
const old = computed(
  () =>
    !!sample.value?.start &&
    !!current.value?.started &&
    sample.value.start < current.value.started * 1000,
)
const unverified = computed(
  () => !!result.value && !sameRevisions(result.value.revisions, activation.current.value),
)
watch(active, (onPage) => {
  if (onPage && visible.value) void activation.refresh()
})
function searchLogs() {
  pendingLogSearch.value = sample.value?.host || sample.value?.destination_ip
}
const sample = shallowRef<ConnectionRow>()
const device = ref('')
const result = shallowRef<TraceEvidence>()
const loading = ref(false)
const failed = ref(false)
const summary = computed(() => (sample.value ? traceSteps(sample.value, result.value) : undefined))
function address(ip: string, port: string) {
  if (!ip || !port) return ip || port
  return ip.includes(':') ? `[${ip}]:${port}` : `${ip}:${port}`
}
const time = (ms: number) => new Date(ms).toLocaleString(locale.value)
let controller: AbortController | undefined

function open(row: ConnectionRow, label: string) {
  sample.value = { ...row, chains: [...row.chains] }
  device.value = label
  visible.value = true
  void load()
}
async function load() {
  if (!sample.value) return
  controller?.abort()
  void activation.refresh()
  const request = new AbortController()
  controller = request
  loading.value = true
  failed.value = false
  result.value = undefined
  owner.value = undefined
  try {
    const data = await traceConnection(sample.value, request.signal)
    if (request.signal.aborted) return
    result.value = data
    if (
      data.rule_index !== undefined &&
      data.matches === 1 &&
      sample.value.start > 0 &&
      data.revisions.state === 'applied' &&
      data.revisions.active &&
      !old.value
    ) {
      const linked = await resolvePolicy(data.revisions.active, data.rule_index).catch(
        () => undefined,
      )
      if (!request.signal.aborted) owner.value = linked
    }
  } catch {
    if (!request.signal.aborted) failed.value = true
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}
watch(visible, (value) => {
  if (!value) controller?.abort()
})
onBeforeUnmount(() => controller?.abort())
</script>
<template>
  <Dialog
    v-model:visible="visible"
    :header="t('lifecycle.trace')"
    modal
    position="right"
    class="ml-auto h-dvh max-h-dvh w-full max-w-xl rounded-none"
  >
    <div
      v-if="sample && summary"
      class="space-y-4 break-words text-sm text-text-primary"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-mono text-xs">
          {{ sample.start ? time(sample.start) : t('lifecycle.unavailable') }}
        </span>
        <Button
          variant="ghost"
          size="sm"
          :loading="loading"
          @click="load"
        >
          {{ t('compatibility.refresh') }}
        </Button>
      </div>
      <section class="space-y-1 rounded-control bg-bg-tertiary p-3">
        <h4 class="font-semibold">
          {{ t('managed.links.evidence') }} · {{ sample.host || sample.destination_ip }}
        </h4>
        <p>{{ sample.inbound || '—' }} → {{ sample.chains.join(' → ') || '—' }}</p>
        <p
          v-if="current?.started"
          class="text-xs text-text-secondary"
        >
          {{ t('lifecycle.started') }} · {{ time(current.started * 1000) }}
        </p>
        <p
          v-if="old"
          class="text-warning"
        >
          {{ t('managed.links.old') }}
        </p>
        <p
          v-if="unverified && !activation.checking.value"
          class="text-warning"
        >
          {{ t(activation.current.value ? 'managed.links.change' : 'managed.links.unverified') }}
        </p>
        <div class="flex flex-wrap gap-3 text-primary underline">
          <RouterLink
            v-if="owner && !unverified && !old"
            :to="{ path: '/dashboard/route/policies', query: { policy: owner.id } }"
          >
            {{ owner.name }}
          </RouterLink>
          <template v-if="!unverified">
            <RouterLink
              v-for="tag in result?.sets"
              :key="tag"
              :to="focusLink(FOCUS_PAGES.ruleSets, tag)"
            >
              {{ tag }}
            </RouterLink>
          </template>
          <RouterLink
            v-if="sample.host || sample.destination_ip"
            to="/dashboard/logs"
            @click="searchLogs"
          >
            {{ t('managed.links.viewLogs') }}
          </RouterLink>
        </div>
      </section>
      <p
        v-if="loading"
        role="status"
      >
        {{ t('common.loading') }}
      </p>
      <Alert
        v-else-if="failed"
        type="error"
      >
        {{ t('lifecycle.failure') }}
      </Alert>
      <Alert
        v-else-if="summary.first"
        type="info"
      >
        <h4 class="font-semibold">{{ t('lifecycle.next') }}</h4>
        <p>{{ t('lifecycle.tests.' + summary.first.id) }}</p>
        <RouterLink
          :to="
            summary.first.id === 'dns'
              ? '/dashboard/diagnostics/dns'
              : '/dashboard/diagnostics/route'
          "
          class="font-medium text-primary underline"
        >
          {{ t('lifecycle.diagnostics') }}
        </RouterLink>
      </Alert>
      <component
        :is="connectionChecks"
        v-if="visible"
        :sample="sample"
        :pending="current?.state === 'pending'"
      />
      <ol class="divide-y divide-border rounded-surface border border-border bg-bg-secondary px-3">
        <li
          v-for="step in summary.steps"
          :key="step.id"
          class="space-y-1 py-3 [overflow-wrap:anywhere]"
        >
          <div class="flex items-center justify-between gap-2">
            <h4 class="font-semibold">{{ t('lifecycle.steps.' + step.id) }}</h4>
            <span
              class="text-xs"
              :class="step.confidence === 'ambiguous' ? 'text-warning' : 'text-text-secondary'"
            >
              {{ t('lifecycle.' + step.confidence) }}
            </span>
          </div>
          <p v-if="step.id === 'source'">
            {{
              [device, address(sample.source_ip, sample.source_port)].filter(Boolean).join(' · ') ||
              '—'
            }}
          </p>
          <p v-else-if="step.id === 'inbound'">
            {{ sample.inbound || '—' }} · {{ sample.network }}
          </p>
          <p v-else-if="step.id === 'destination'">
            {{
              [sample.host, address(sample.destination_ip, sample.destination_port)]
                .filter(Boolean)
                .join(' · ') || '—'
            }}
          </p>
          <template v-else-if="step.id === 'dns'">
            <p v-if="result?.answers.length">{{ result.answers.join(', ') }}</p>
            <p>{{ t('lifecycle.resolver') }} · {{ result?.resolvers.join(', ') || '—' }}</p>
            <p class="text-xs text-text-secondary">
              {{ t(result?.answers.length ? 'lifecycle.uncertainDNS' : 'lifecycle.noDNS') }}
            </p>
          </template>
          <template v-else-if="step.id === 'rule'">
            <code>{{ sample.rule || '—' }}</code>
            <p
              v-if="result?.rule_index !== undefined"
              class="text-xs text-text-secondary"
            >
              {{ t('lifecycle.predicted') }} · route.rules[{{ result.rule_index }}]
              {{ result.sets.join(', ') }}
            </p>
            <p
              v-else-if="sample.rule !== 'final'"
              class="text-xs text-text-secondary"
            >
              {{
                t(
                  result?.matches && result.matches > 1
                    ? 'lifecycle.duplicate'
                    : 'lifecycle.noMatch',
                )
              }}
            </p>
          </template>
          <p v-else-if="step.id === 'chain'">{{ sample.chains.join(' → ') || '—' }}</p>
          <template v-else>
            <p>
              <RouterLink
                v-if="result?.subscription && result.subscription_id && !result.ownership_changed"
                class="text-primary underline"
                :to="focusLink(FOCUS_PAGES.subscriptions, result.subscription_id)"
              >
                {{ result.subscription }}
              </RouterLink>
              <template v-else>{{ result?.subscription || '—' }}</template>
            </p>
            <p
              v-if="result?.subscription"
              class="text-xs text-text-secondary"
            >
              {{ t('lifecycle.refreshed') }} · {{ result.refreshed ? time(result.refreshed) : '—' }}
            </p>
            <div
              v-if="result?.health"
              class="space-y-1 rounded-control bg-bg-tertiary p-2"
            >
              <p class="text-xs text-text-secondary">
                {{ t('checks.latest') }} · {{ time(result.health.at) }}
              </p>
              <p>{{ t('checks.' + result.health.state, { ms: result.health.delay_ms ?? 0 }) }}</p>
              <p class="text-xs">
                {{
                  t('checks.provider', {
                    reachable: result.health.reachable,
                    total: result.health.total,
                    skipped: result.health.skipped,
                  })
                }}
              </p>
            </div>
            <p
              v-else-if="result?.subscription"
              class="text-xs text-text-secondary"
            >
              {{ t('checks.noSample') }}
            </p>
          </template>
        </li>
      </ol>
      <RevisionSummary
        v-if="current"
        :value="current"
        historical
      />
      <RouterLink
        to="/dashboard/diagnostics/route"
        class="block font-medium text-primary underline"
      >
        {{ t('lifecycle.simulate') }}
      </RouterLink>
    </div>
  </Dialog>
</template>
