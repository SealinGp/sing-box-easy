<script setup lang="ts">
import { computed, watchEffect, onBeforeUnmount } from 'vue'
import { useInstance } from './store'
import { useI18n } from 'vue-i18n'
defineProps<{ inline?: boolean }>()
const { t } = useI18n()
const device = useInstance()
const label = computed(
  () => device.effective.map((r) => t('machine.' + r)).join(' · ') || t('machine.unknown'),
)
const original = document.title
watchEffect(() => {
  document.title = [device.name, label.value, 'Sing Box Easy'].join(' · ')
})
onBeforeUnmount(() => {
  document.title = original
})
</script>
<template>
  <span
    class="min-w-0 max-w-full"
    :class="inline ? 'flex items-center gap-1 text-xs' : 'grid gap-0.5'"
    :title="device.name + ' · ' + label"
  >
    <span
      class="truncate font-semibold"
      :class="inline ? 'max-w-[40%]' : 'text-sm'"
    >
      {{ device.name }}
    </span>
    <span class="truncate text-xs font-normal text-text-secondary">
      {{ inline ? '· ' : '' }}{{ label }}{{ device.mismatch ? ' ⚠' : '' }}
    </span>
  </span>
</template>
