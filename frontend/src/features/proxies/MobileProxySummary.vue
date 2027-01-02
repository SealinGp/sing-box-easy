<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRightIcon, ServerStackIcon } from '@heroicons/vue/24/outline'
import { focusLink, FOCUS_PAGES } from '../../shared/focusTarget'
import { displayName } from '../../shared/outboundName'
import { latencyDisplay } from './internal/proxyGroups'
import { useRuntimeProxies } from './internal/useRuntimeProxies'

const props = defineProps<{ running: boolean }>()
const { t } = useI18n()
const { view, error } = useRuntimeProxies(toRef(props, 'running'), () => t('proxies.loadFailed'))
const group = computed(() => view.value?.groups[0])
const latency = computed(() => latencyDisplay(group.value?.delay ?? 0, true, t))
</script>

<template>
  <RouterLink
    :to="group ? focusLink(FOCUS_PAGES.proxies, group.name) : '/dashboard/proxies'"
    class="flex min-h-16 items-center gap-2 rounded-2xl bg-bg-secondary px-4 py-2 focus-visible:outline-2 focus-visible:outline-primary"
  >
    <span class="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
      <ServerStackIcon class="size-5" />
    </span>
    <span class="min-w-0 flex-1">
      <span
        v-if="group"
        class="block truncate text-xs text-text-secondary"
      >
        {{ group.name }}
      </span>
      <strong class="block truncate text-[13px] leading-4">
        {{
          group?.now
            ? displayName(group.now)
            : error
              ? t('proxies.loadFailed')
              : t('nav.mobileProxies')
        }}
      </strong>
    </span>
    <span
      v-if="group"
      class="shrink-0 text-xs font-semibold tabular-nums"
      :class="latency.color"
    >
      {{ latency.label }}
    </span>
    <ChevronRightIcon class="size-4 shrink-0 text-text-secondary" />
  </RouterLink>
</template>
