<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { diagnosticsService } from './client'
import { inputs, compareRoute, compareDns, type ConnectionSample } from './connectionChecks'
import type { DnsProbeResult } from './dnsprobe'
import type { RouteProbeResult } from './routeprobe'
import Button from '../../shared/ui/Button.vue'
import Alert from '../../shared/ui/Alert.vue'

const props = defineProps<{ sample: ConnectionSample; pending: boolean }>()
const { t, locale } = useI18n()
const request = computed(() => inputs(props.sample))
const route = shallowRef<RouteProbeResult>()
const dns = shallowRef<DnsProbeResult>()
const answers = computed(() => (dns.value ? compareDns(props.sample, dns.value) : undefined))
const busy = ref<'dns' | 'route'>()
const failure = ref(false)
const checked = ref<Partial<Record<'dns' | 'route', number>>>({})
const time = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString(locale.value) : '')
let controller: AbortController | undefined

function reset() {
  controller?.abort()
  route.value = undefined
  dns.value = undefined
  checked.value = {}
  failure.value = false
  busy.value = undefined
}
watch(() => props.sample, reset, { flush: 'sync' })
onBeforeUnmount(reset)

async function run(kind: 'dns' | 'route') {
  const data = request.value
  if (busy.value || !data[kind]) return
  const active = new AbortController()
  controller = active
  busy.value = kind
  failure.value = false
  try {
    if (kind === 'dns' && data.dns) {
      dns.value = undefined
      const result = await diagnosticsService.probeDns(data.dns, active.signal)
      if (!active.signal.aborted) dns.value = result
    } else if (kind === 'route' && data.route) {
      route.value = undefined
      const result = await diagnosticsService.probeRoute(data.route, active.signal)
      if (!active.signal.aborted) route.value = result
    }
    if (!active.signal.aborted) checked.value[kind] = Date.now()
  } catch {
    if (!active.signal.aborted) failure.value = true
  } finally {
    if (!active.signal.aborted) busy.value = undefined
  }
}
</script>

<template>
  <section
    v-if="request.dns || request.route"
    class="space-y-2 rounded-surface border border-border p-3 [overflow-wrap:anywhere]"
  >
    <h4 class="font-semibold">{{ t('checks.title') }}</h4>
    <p class="text-xs text-text-secondary">{{ t('checks.scope') }}</p>
    <p
      v-if="pending"
      class="text-xs text-warning"
    >
      {{ t('checks.pending') }}
    </p>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="request.dns"
        size="sm"
        variant="secondary"
        :loading="busy === 'dns'"
        :disabled="!!busy"
        @click="run('dns')"
      >
        {{ t('checks.dns', { type: request.dns.type }) }}
      </Button>
      <Button
        v-if="request.route"
        size="sm"
        variant="secondary"
        :loading="busy === 'route'"
        :disabled="!!busy"
        @click="run('route')"
      >
        {{ t('checks.route') }}
      </Button>
    </div>
    <Alert
      v-if="failure"
      type="error"
    >
      {{ t('checks.failure') }}
    </Alert>
    <div
      aria-live="polite"
      class="space-y-2"
    >
      <div
        v-if="dns && answers"
        class="space-y-1 border-t border-border pt-2"
      >
        <p class="text-xs text-text-secondary">
          DNS · {{ time(checked.dns) }} · {{ dns.domain }} · {{ dns.query_type }}
        </p>
        <p>{{ answers.records.join(', ') || t('checks.noAnswer') }}</p>
        <p
          v-if="dns.attribution?.server"
          class="text-xs text-text-secondary"
        >
          {{ t('lifecycle.predicted') }} · {{ dns.attribution.server }}
        </p>
        <p class="font-medium">{{ t('checks.' + answers.verdict) }}</p>
      </div>
      <div
        v-if="route"
        class="space-y-1 border-t border-border pt-2"
      >
        <p class="text-xs text-text-secondary">
          {{ t('lifecycle.predicted') }} · {{ time(checked.route) }} · {{ route.network }}/{{
            route.port
          }}
          · {{ route.destination }}
          <span v-if="route.ip && route.domain">· {{ route.ip }}</span>
        </p>
        <p>
          <code v-if="route.matched_index >= 0">route.rules[{{ route.matched_index }}]</code>
          <code v-else>{{ route.outbound_source }}</code>
          → {{ route.outbound || route.action }}
        </p>
        <p class="font-medium">{{ t('checks.' + compareRoute(sample, route)) }}</p>
        <p
          v-if="!route.exact || route.resolve_error"
          class="text-xs text-warning"
        >
          {{ t('checks.partial') }}
        </p>
      </div>
    </div>
  </section>
</template>
