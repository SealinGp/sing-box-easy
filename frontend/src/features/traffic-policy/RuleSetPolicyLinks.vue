<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { RuleSetLinks } from './referenceIndex'
defineProps<{ tag: string; links?: RuleSetLinks; loading: boolean }>()
defineEmits<{ configure: [tag: string, event: MouseEvent]; retry: [] }>()
const { t } = useI18n()
</script>
<template>
  <div class="space-y-1 text-xs whitespace-normal">
    <button
      type="button"
      class="min-h-7 font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-primary"
      :data-configure-set="tag"
      @click="$emit('configure', tag, $event)"
    >
      {{ t('managed.links.configure') }}
    </button>
    <details
      v-if="links"
      class="text-text-secondary"
    >
      <summary class="cursor-pointer">
        {{
          t('managed.links.count', {
            p: links.policies.length,
            r: links.route.length,
            d: links.dns.length,
          })
        }}
      </summary>
      <div class="mt-1 flex flex-col items-start gap-1 break-all">
        <RouterLink
          v-for="p in links.policies"
          :key="p.id"
          class="text-primary underline"
          :to="{ path: '/dashboard/route/policies', query: { policy: p.id } }"
        >
          {{ p.name }}
        </RouterLink>
        <RouterLink
          v-for="part in ['route', 'dns'] as const"
          :key="part"
          class="text-primary underline"
          :to="'/dashboard/' + part + '/rules'"
        >
          {{ t('managed.ux.' + part) }} · {{ links[part].map((i) => '#' + i).join(', ') || '—' }}
        </RouterLink>
      </div>
    </details>
    <span v-else-if="loading">{{ t('common.loading') }}</span>
    <button
      v-else
      type="button"
      class="block text-warning underline"
      @click="$emit('retry')"
    >
      {{ t('managed.links.unknown') }}
    </button>
  </div>
</template>
