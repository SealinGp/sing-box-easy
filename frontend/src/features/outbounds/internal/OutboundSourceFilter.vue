<script setup lang="ts">
import { computed } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import Button from '../../../shared/ui/Button.vue'
import { useOutboundsStore } from '../store'
const props = defineProps<{
  source: string
  subscriptions: Readonly<Record<string, string>>
  subscriptionId: (tag: string) => string
}>()
const emit = defineEmits<{ change: [value: string] }>()
const store = useOutboundsStore()
const feeds = computed(() => {
  const all = { ...props.subscriptions }
  for (const item of store.outbounds) {
    const id = props.subscriptionId(item.tag)
    if (id) all[id] ??= id
  }
  if (props.source.startsWith('subscription:')) {
    const id = props.source.slice('subscription:'.length)
    all[id] ??= id
  }
  return all
})
</script>
<template>
  <div class="flex min-w-0 max-w-full items-center gap-2 max-md:w-full md:contents">
    <select
      :value="source"
      :aria-label="$t('outbounds.table.subscription')"
      class="min-w-0 max-w-full h-11 max-md:flex-1 md:mb-3 md:h-8 rounded-control border border-border bg-bg-secondary px-2 text-sm text-text-primary"
      @change="emit('change', ($event.target as HTMLSelectElement).value)"
    >
      <option value="">{{ $t('nav.allSources') }}</option>
      <option value="rules">{{ $t('nav.nodeRules') }}</option>
      <option value="local">{{ $t('nav.localSource') }}</option>
      <option value="subscriptions">{{ $t('nav.allFeeds') }}</option>
      <option
        v-for="(name, id) in feeds"
        :key="id"
        :value="'subscription:' + id"
      >
        {{ name }}
      </option>
    </select>
    <Button
      v-if="source"
      variant="ghost"
      class="max-md:size-11 max-md:px-0"
      :title="$t('nav.clearSource')"
      :aria-label="$t('nav.clearSource')"
      size="sm"
      @click="emit('change', '')"
    >
      <XMarkIcon
        class="size-4 md:hidden"
        aria-hidden="true"
      />
      <span class="max-md:hidden">{{ $t('nav.clearSource') }}</span>
    </Button>
  </div>
</template>
