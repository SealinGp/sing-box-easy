<script setup lang="ts">
import { computed, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { diagnosticsService } from './client'
import { inputs, compareRoute, compareDns, type ConnectionSample } from './connectionChecks'
import { createDnsCheck, createSampleCheck } from './sampleCheck'
import { activation } from '../../shared/config/activation'
import Button from '../../shared/ui/Button.vue'
import Alert from '../../shared/ui/Alert.vue'

const props = defineProps<{ sample: ConnectionSample; pending: boolean }>()
const { t, locale } = useI18n()
const request = computed(() => inputs(props.sample))
const routeCheck = createSampleCheck(diagnosticsService.probeRoute.bind(diagnosticsService))
const dnsCheck = createDnsCheck(diagnosticsService.probeDns.bind(diagnosticsService))
const { result: route, failure: routeError, busy: checkingRoute, stale: oldRoute } = routeCheck
const { result: dns, failure: dnsError, busy: checkingDns, stale: oldDns } = dnsCheck
const answers = computed(() => (dns.value ? compareDns(props.sample, dns.value) : undefined))
const time = (ms: number) => (ms ? new Date(ms).toLocaleTimeString(locale.value) : '')
function invalidate() {
  routeCheck.invalidate()
  dnsCheck.invalidate()
}
watch(
  [
    () => props.sample,
    () => JSON.stringify(request.value),
    () => activation.current.value?.saved,
    () => activation.current.value?.started,
    () => activation.current.value?.active,
    () => activation.current.value?.state,
  ],
  invalidate,
  { flush: 'sync' },
)
onBeforeUnmount(invalidate)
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
        :loading="checkingDns"
        @click="dnsCheck.run(request.dns)"
      >
        {{ dnsError ? t('managed.links.retryDNS') : t('checks.dns', { type: request.dns.type }) }}
      </Button>
      <Button
        v-if="request.route"
        size="sm"
        variant="secondary"
        :loading="checkingRoute"
        @click="routeCheck.run(request.route)"
      >
        {{ routeError ? t('managed.links.retryRoute') : t('checks.route') }}
      </Button>
    </div>
    <Alert
      v-if="dnsError"
      type="error"
    >
      DNS · {{ t('managed.links.' + dnsError) }}
    </Alert>
    <Alert
      v-if="routeError"
      type="error"
    >
      {{ t('checks.route') }} · {{ t('managed.links.' + routeError) }}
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
          {{ t('managed.links.live') }} DNS · {{ time(dnsCheck.checked.value) }} ·
          {{ dns.domain }} · {{ dns.query_type }}
        </p>
        <p>{{ answers.records.join(', ') || t('checks.noAnswer') }}</p>
        <p
          v-if="dns.attribution?.server"
          class="text-xs text-text-secondary"
        >
          {{ t('lifecycle.predicted') }} · {{ dns.attribution.server }}
        </p>
        <p
          v-if="oldDns"
          class="text-warning"
        >
          {{ t('managed.links.stale') }}
        </p>
        <p
          v-else
          class="font-medium"
        >
          {{ t('checks.' + answers.verdict) }}
        </p>
      </div>
      <div
        v-if="route"
        class="space-y-1 border-t border-border pt-2"
      >
        <p class="text-xs text-text-secondary">
          {{ t('lifecycle.predicted') }} · {{ time(routeCheck.checked.value) }} ·
          {{ route.network }}/{{ route.port }} · {{ route.destination }}
          <span v-if="route.ip && route.domain">· {{ route.ip }}</span>
        </p>
        <p>
          <code v-if="route.matched_index >= 0">route.rules[{{ route.matched_index }}]</code>
          <code v-else>{{ route.outbound_source }}</code>
          → {{ route.outbound || route.action }}
        </p>
        <p
          v-if="oldRoute"
          class="text-warning"
        >
          {{ t('managed.links.stale') }}
        </p>
        <p
          v-else
          class="font-medium"
        >
          {{ t('checks.' + compareRoute(sample, route)) }}
        </p>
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
