<script setup lang="ts">
const query = defineModel<string>({ required: true })
defineProps<{ label: string }>()
</script>
<template>
  <input
    v-model="query"
    type="search"
    :aria-label="label"
    :placeholder="label"
    class="mb-3 h-8 w-full max-w-md rounded-control border border-gray-300 bg-white px-2.5 text-sm dark:border-gray-600 dark:bg-gray-800"
    @keydown.esc.stop="query = ''"
  />
</template>
