<script setup lang="ts">
import { computed, watch } from 'vue'
import ProxiesPage from '../features/proxies/ProxiesPage.vue'
import { useOutboundsStore } from '../features/outbounds/store'
import { useServiceStore } from '../features/service/store'
import { provideProxies } from './proxies'

import ClashSetup from './ClashSetup.vue'
import { useClashSetup } from './useClashSetup'
import { useWorkspaceActive } from '../shared/ui/workspaceContext'
provideProxies()
const setup = useClashSetup()
const { ready } = setup
const service = useServiceStore()
const outbounds = useOutboundsStore()
const managed = computed(() => new Set(outbounds.managedTags))
// A missing config only hides links to the rules that generated these groups.
watch(
  useWorkspaceActive(),
  (on) => {
    if (on) void outbounds.fetchOutbounds().catch(() => undefined)
  },
  { immediate: true },
)
</script>

<template>
  <ClashSetup
    v-if="!ready"
    :setup="setup"
  />
  <ProxiesPage
    v-show="ready"
    :available="ready"
    @unavailable="setup.runtimeFailed"
    :managed="managed"
    :configured="[...outbounds.outbounds, ...outbounds.endpoints]"
    :status-pending="!service.status && !service.error"
  />
</template>
