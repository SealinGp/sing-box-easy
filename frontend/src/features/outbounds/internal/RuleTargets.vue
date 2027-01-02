<script setup lang="ts">
import { inject } from 'vue'
import { nodeRulesPageKey } from './nodeRulesPageContext'
import { focusLink, FOCUS_PAGES } from '../../../shared/focusTarget'
defineProps<{ name: string }>()
const { configured } = inject(nodeRulesPageKey)!
</script>
<template>
  <div
    v-if="configured"
    class="flex flex-wrap gap-x-3 text-xs"
  >
    <template v-if="configured.has(name)">
      <RouterLink
        class="inline-flex min-h-8 max-md:min-h-11 items-center text-primary hover:underline focus-visible:outline-2"
        :to="focusLink(FOCUS_PAGES.outbounds, name)"
      >
        {{ $t('nav.viewOutbounds') }} →
      </RouterLink>
      <RouterLink
        class="inline-flex min-h-8 max-md:min-h-11 items-center text-primary hover:underline focus-visible:outline-2"
        :to="focusLink(FOCUS_PAGES.proxies, name)"
      >
        {{ $t('nav.viewRuntime') }} →
      </RouterLink>
    </template>
    <span
      v-else
      class="text-text-secondary"
    >
      {{ $t('nav.notGenerated') }}
    </span>
  </div>
</template>
