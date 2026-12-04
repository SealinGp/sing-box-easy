<script setup lang="ts">
import Config from '../features/config/Config.vue'
import { trafficPolicyService } from '../features/traffic-policy/client'
import { serviceControlService } from '../features/service/client'
const actions = {
  reviewImpact: trafficPolicyService.impact,
  restart: () => serviceControlService.restartService(),
}
</script>

<template>
  <Config :actions="actions" />
</template>
