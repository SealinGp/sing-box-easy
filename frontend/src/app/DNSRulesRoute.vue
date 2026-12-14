<script setup lang="ts">
import DNSRules from '../features/dns/DNSRules.vue'
import { useRuleOwnership } from '../features/traffic-policy/useRuleOwnership'
import PolicyRuleBlock from '../features/traffic-policy/PolicyRuleBlock.vue'
import { canManageDNS } from './canManageDNS'
const ownership = useRuleOwnership()
</script>

<template>
  <DNSRules
    :ownership="ownership"
    :can-manage="canManageDNS"
    :policy-block="PolicyRuleBlock"
  />
</template>
