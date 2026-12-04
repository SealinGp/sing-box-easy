<script setup lang="ts">
import RoutingRules from '../features/routing/RoutingRules.vue'
import { useRuleOwnership } from '../features/traffic-policy/useRuleOwnership'
const ownership = useRuleOwnership()
</script>

<template>
  <RoutingRules :ownership="ownership" />
</template>
