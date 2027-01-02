<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { FOCUS_PAGES, focusLink } from '../focusTarget'

import { computed, inject } from 'vue'
import { configCatalogKey } from '../config/catalog'
const props = defineProps<{ tag: string }>()
const endpoints = inject(configCatalogKey, null)?.().endpoints
const tunnel = computed(() => endpoints?.value.some((e) => e.tag === props.tag))
</script>

<template>
  <RouterLink
    :to="focusLink(tunnel ? FOCUS_PAGES.endpoints : FOCUS_PAGES.proxies, tag)"
    :title="tunnel ? $t('nav.endpoints') + ' · ' + tag : $t('proxies.openFocused', { name: tag })"
    class="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-current focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-primary"
    @mousedown.stop
    @click.stop
  >
    <span v-if="tunnel">{{ $t('nav.endpoints') }} · {{ tag }}</span>
    <slot v-else>{{ tag }}</slot>
  </RouterLink>
</template>
