<script setup lang="ts">
import { computed } from 'vue'
import RoutingConditionNode from '../../../shared/config/rules/RoutingConditionNode.vue'
import { routeConditionTree } from '../../../shared/config/rules/routeRulePresentation'

const props = defineProps<{ rule: Record<string, unknown>; compact?: boolean }>()
const condition = computed(() => routeConditionTree(props.rule))
</script>

<template>
  <RoutingConditionNode
    :node="condition"
    :compact="compact"
  />
</template>
