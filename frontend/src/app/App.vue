<script setup lang="ts">
import AppUpdateRecovery from '../features/updates/AppUpdateRecovery.vue'
import Toast from '../shared/ui/volt/Toast.vue'
import ConfirmDialog from '../shared/ui/ConfirmDialog.vue'
import ConfigProblemDialog from './recovery/ConfigProblemDialog.vue'
</script>

<template>
  <!-- Match the dashboard height so Safari cannot pan the document behind the workspace. -->
  <div class="min-h-dvh bg-bg-primary">
    <router-view />
    <Toast position="top-center" />
    <ConfirmDialog />
    <ConfigProblemDialog />
    <AppUpdateRecovery />
  </div>
</template>
