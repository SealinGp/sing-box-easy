<script setup lang="ts">
import { ref, useAttrs } from 'vue'
import Tooltip from '../shared/ui/Tooltip.vue'
import { useI18n } from 'vue-i18n'
import ActionIcon from './ActionIcon.vue'
withDefaults(
  defineProps<{
    action: 'edit' | 'delete'
    label?: string
    loading?: boolean
    disabled?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  { type: 'button' },
)
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const trigger = ref<HTMLElement>()
const { t } = useI18n()
</script>

<template>
  <button
    ref="trigger"
    v-bind="{ ...attrs, title: undefined }"
    :type="type"
    class="icon-action semantic-action paired-action:w-auto paired-action:min-w-7 paired-action:min-h-8 paired-action:h-auto paired-action:px-2.5 paired-action:py-1 paired-action:gap-1.5 paired-action:text-[14px] paired-action:font-semibold paired-action:[&_.semantic-action-label]:inline ui-control"
    :class="{ 'icon-action-danger': action === 'delete' }"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    :aria-label="label || t(`common.${action}`)"
  >
    <span
      v-if="loading"
      class="h-4 w-4 animate-spin rounded-full border-[1.5px] border-current border-t-transparent"
      aria-hidden="true"
    />
    <ActionIcon
      v-else
      :action="action"
    />
    <span
      class="semantic-action-label hidden"
      aria-hidden="true"
    >
      {{ label || t(`common.${action}`) }}
    </span>
  </button>
  <Tooltip :target="trigger">
    <template #content>{{ label || t(`common.${action}`) }}</template>
  </Tooltip>
</template>
