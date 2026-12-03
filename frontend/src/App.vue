<script setup lang="ts">
import AppUpdateRecovery from './components/AppUpdateRecovery.vue'
import Toast from './volt/Toast.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import ConfigProblemDialog from './components/ConfigProblemDialog.vue'
</script>

<template>
  <div class="min-h-screen bg-bg-primary">
    <router-view />
    <Toast position="top-center" />
    <ConfirmDialog />
    <ConfigProblemDialog />
    <AppUpdateRecovery />
  </div>
</template>
