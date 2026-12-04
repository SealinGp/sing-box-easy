<script setup lang="ts">
import Inbounds from '../features/inbounds/Inbounds.vue'
import DeploymentProfile from './settings/DeploymentProfile.vue'
</script>

<template>
  <Inbounds>
    <template #deployment="{ refresh }"><DeploymentProfile @applied="refresh" /></template>
  </Inbounds>
</template>
