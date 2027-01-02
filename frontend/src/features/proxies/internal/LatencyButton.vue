<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
import { latencyDisplay } from './proxyGroups'

const props = defineProps<{
  delay: number
  testing: boolean
  label: string
  phone: boolean
  nested?: boolean
}>()
const emit = defineEmits<{ test: [] }>()
const { t } = useI18n()
const display = computed(() => latencyDisplay(props.delay, props.phone, t))
const value = computed(() => (props.testing ? t('proxies.testing') : display.value.label))
function test() {
  if (!props.testing) emit('test')
}
</script>

<template>
  <!-- A node card can itself be a button. Keep its test control independent. -->
  <TooltipTarget
    :as="nested ? 'span' : 'button'"
    :type="nested ? undefined : 'button'"
    :role="nested ? 'button' : undefined"
    :tabindex="nested ? 0 : undefined"
    :disabled="!nested && testing"
    :aria-disabled="testing"
    :aria-label="`${label} · ${value}`"
    :text="label"
    class="lat-badge inline-flex flex-none cursor-pointer items-center justify-center text-center font-semibold whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary aria-disabled:cursor-wait"
    :class="[
      display.color,
      display.background,
      phone
        ? 'min-h-11 min-w-12 border-0 bg-transparent p-0 text-xs leading-4'
        : 'min-w-[46px] rounded-full px-[7px] py-px text-[11px] transition-shadow [&:hover:not([aria-disabled=true])]:shadow-[0_0_0_1.5px_currentColor]',
      { 'motion-safe:animate-pulse': testing },
    ]"
    @click.stop="test"
    @keydown.enter.stop.prevent="test"
    @keydown.space.stop.prevent="test"
  >
    {{ value }}
  </TooltipTarget>
</template>
