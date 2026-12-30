<script setup lang="ts">
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import { useMobile } from './useMobile'
const query = defineModel<string>()
const { t } = useMobile()
</script>
<template>
  <label class="relative block min-w-0 flex-1">
    <MagnifyingGlassIcon
      class="pointer-events-none absolute z-10 top-3 left-3 size-5 text-text-secondary"
    />
    <input
      v-model="query"
      type="search"
      :aria-label="t('search')"
      :placeholder="t('search')"
      class="min-h-11 w-full rounded-xl! border-none! bg-bg-secondary! pl-10!"
    />
  </label>
</template>
