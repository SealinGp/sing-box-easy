<script setup lang="ts">
import RuleSets from '../features/routing/RuleSets.vue'
import { trafficPolicyService } from '../features/traffic-policy/client'
import type { RuleSet } from '../shared/config/routeConfig'

async function rename(before: RuleSet, after: RuleSet) {
  const plan = await trafficPolicyService.plan({
    action: 'edit_and_rename_rule_set',
    rule_set_edit: { before, after },
  })
  await trafficPolicyService.commit(plan.command)
}
</script>

<template>
  <RuleSets :rename="rename" />
</template>
