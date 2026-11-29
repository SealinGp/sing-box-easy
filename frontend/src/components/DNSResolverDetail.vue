<script setup lang="ts">
import { computed } from 'vue'
import { useDNSStore } from '../stores/dns'
import { dnsServerAddress } from '../utils/dnsServerLabel'

const props = defineProps<{ tag: string; timeout?: unknown }>()
const store = useDNSStore()
const server = computed(() => store.dnsServers.find((s) => s.tag === props.tag))
const ports: Record<string, number> = { udp: 53, tcp: 53, tls: 853, quic: 853, https: 443, h3: 443 }
const endpoint = computed(() => {
  const s = server.value
  if (!s) return ''
  const address = dnsServerAddress(s)
  return 'server' in s && !s.server_port && ports[s.type] ? address + ':' + ports[s.type] : address
})
const extra = computed(() => {
  const s = server.value
  if (!s) return []
  const lines: string[] = []
  if ('detour' in s && s.detour) lines.push('→ ' + s.detour)
  if ('path' in s && s.path) lines.push(...[s.path].flat())
  if (s.type === 'hosts') {
    for (const [host, addresses] of Object.entries(s.predefined ?? {}))
      lines.push(host + ' → ' + [addresses].flat().join(', '))
  }
  return lines
})
</script>
<template>
  <component
    :is="extra.length ? 'details' : 'div'"
    class="text-xs"
  >
    <component
      :is="extra.length ? 'summary' : 'div'"
      :class="{ 'cursor-pointer': extra.length }"
    >
      <strong>{{ tag }}</strong>
      <span class="ml-1 break-all text-text-secondary">
        {{ server ? (server.type || 'legacy').toUpperCase() : $t('managed.serverUnavailable') }}
        {{ endpoint }}
        <template v-if="timeout">({{ $t('managed.queryTimeout', { timeout }) }})</template>
      </span>
    </component>
    <div
      v-if="extra.length"
      class="mt-1 space-y-1 pl-4 text-text-secondary"
    >
      <p
        v-for="(line, i) in extra"
        :key="i"
        class="break-all"
      >
        {{ line }}
      </p>
    </div>
  </component>
</template>
