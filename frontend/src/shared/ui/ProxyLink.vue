<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { FOCUS_PAGES, focusLink } from '../focusTarget'

defineProps<{ tag: string }>()
</script>

<template>
  <RouterLink
    :to="focusLink(FOCUS_PAGES.proxies, tag)"
    :title="$t('proxies.openFocused', { name: tag })"
    class="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
    @mousedown.stop
    @click.stop
  >
    <slot>{{ tag }}</slot>
  </RouterLink>
</template>
