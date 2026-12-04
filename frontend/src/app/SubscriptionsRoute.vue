<script setup lang="ts">
import SubscriptionsPage from '../features/subscriptions/SubscriptionsPage.vue'
import { ensureDeployment, useDeployment } from './useDeployment'
import { userService } from '../features/account/client'
import { serviceControlService } from '../features/service/client'

const { authEnabled } = useDeployment()
async function canManageOrphans() {
  await ensureDeployment()
  return !authEnabled.value || (await userService.getMe()).role === 'admin'
}
function restartCore() {
  return serviceControlService.restartService()
}
</script>

<template>
  <SubscriptionsPage
    :can-manage-orphans="canManageOrphans"
    :restart-core="restartCore"
  />
</template>
