<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRightIcon, ServerStackIcon } from '@heroicons/vue/24/outline'
import { focusLink, FOCUS_PAGES } from '../../shared/focusTarget'
import { useRuntimeProxies } from './internal/useRuntimeProxies'

const props = defineProps<{ running: boolean }>()
const { t } = useI18n()
const { view, error } = useRuntimeProxies(toRef(props, 'running'), () => t('proxies.loadFailed'))
const group = computed(() => view.value?.groups[0])
</script>

<template>
  <RouterLink
    :to="group ? focusLink(FOCUS_PAGES.proxies, group.name) : '/dashboard/proxies'"
    class="flex min-h-16 items-center gap-3 rounded-2xl bg-bg-secondary px-4 py-2 focus-visible:outline-2 focus-visible:outline-primary"
  >
    <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
      <ServerStackIcon class="size-5" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block text-sm text-text-secondary">
        {{ group?.name ?? t('nav.mobileProxies') }}
      </span>
      <strong class="block wrap-anywhere">
        {{ group?.now || (error ? t('proxies.loadFailed') : t('nav.mobileProxies')) }}
      </strong>
    </span>
    <span
      v-if="group?.delay"
      class="shrink-0 text-sm font-medium text-primary"
    >
      {{ t('proxies.ms', { n: group.delay }) }}
    </span>
    <ChevronRightIcon class="size-4 shrink-0 text-text-secondary" />
  </RouterLink>
</template>
