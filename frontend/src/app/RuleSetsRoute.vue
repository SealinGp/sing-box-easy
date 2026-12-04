<script setup lang="ts">
import RuleSets from '../features/routing/RuleSets.vue'
import { trafficPolicyService } from '../features/traffic-policy/client'
async function rename(tag: string, replacement: string) {
  const plan = await trafficPolicyService.plan({ action: 'rename_rule_set', id: tag, replacement })
  await trafficPolicyService.commit(plan.command)
}
</script>

<template>
  <RuleSets :rename="rename" />
</template>
