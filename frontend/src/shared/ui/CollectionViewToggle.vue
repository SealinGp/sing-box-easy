<script setup lang="ts">
import { ListBulletIcon, Squares2X2Icon } from '@heroicons/vue/24/outline'
import { useI18n } from 'vue-i18n'
import TooltipTarget from './TooltipTarget.vue'
defineProps<{ modelValue: 'list' | 'cards' }>()
const emit = defineEmits<{ 'update:modelValue': [value: 'list' | 'cards'] }>()
const { t } = useI18n()
</script>
<template>
  <div
    class="collection-view-toggle relative isolate inline-flex shrink-0 gap-0.5 rounded-control border border-border bg-bg-tertiary p-[3px]"
    role="group"
    :aria-label="t('common.collection.view')"
  >
    <span
      class="collection-view-slider pointer-events-none absolute left-[3px] top-[3px] h-7 w-8 rounded-[max(2px,calc(var(--radius-control)-3px))] bg-bg-secondary shadow-[0_1px_3px_rgb(0_0_0/10%),inset_0_0_0_1px_var(--color-border)] transition-transform duration-(--motion-panel) ease-(--motion-continuous) motion-reduce:transition-none"
      :class="modelValue === 'cards' ? 'translate-x-[34px]' : 'translate-x-0'"
      aria-hidden="true"
    />
    <TooltipTarget
      as="button"
      v-for="view in ['list', 'cards'] as const"
      :key="view"
      type="button"
      class="relative z-1 inline-flex h-7 w-8 cursor-pointer items-center justify-center rounded-[max(2px,calc(var(--radius-control)-3px))] bg-transparent text-text-secondary transition-colors duration-(--motion-feedback) ease-(--motion-continuous) hover:text-text-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 aria-pressed:text-primary motion-reduce:transition-none"
      :aria-label="t(`common.collection.${view}`)"
      :text="t(`common.collection.${view}`)"
      :aria-pressed="modelValue === view"
      @click="emit('update:modelValue', view)"
    >
      <component
        :is="view === 'list' ? ListBulletIcon : Squares2X2Icon"
        class="h-5 w-5"
        aria-hidden="true"
      />
    </TooltipTarget>
  </div>
</template>
