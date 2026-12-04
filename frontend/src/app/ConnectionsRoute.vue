<script setup lang="ts">
import ConnectionsPage from '../features/connections/ConnectionsPage.vue'
import { provideConnections } from './connections'

provideConnections()
</script>

<template>
  <ConnectionsPage />
</template>
