<script setup lang="ts">
import { computed } from 'vue'
import ProxiesPage from '../features/proxies/ProxiesPage.vue'
import { useOutboundsStore } from '../features/outbounds/store'
import { useServiceStore } from '../features/service/store'
import { provideProxies } from './proxies'

provideProxies()
const service = useServiceStore()
const outbounds = useOutboundsStore()
const managed = computed(() => new Set(outbounds.managedTags))
// A missing config only hides links to the rules that generated these groups.
void outbounds.fetchOutbounds().catch(() => undefined)
</script>

<template>
  <ProxiesPage
    :managed="managed"
    :configured="[...outbounds.outbounds, ...outbounds.endpoints]"
    :status-pending="!service.status && !service.error"
  />
</template>
