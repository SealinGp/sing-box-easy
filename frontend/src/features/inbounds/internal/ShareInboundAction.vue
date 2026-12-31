<script setup lang="ts">
import { ShareIcon } from '@heroicons/vue/24/outline'
import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
defineProps<{ dock?: boolean }>()
defineEmits<{ click: [] }>()
</script>
<template>
  <TooltipTarget
    as="button"
    type="button"
    :class="dock ? 'collection-tool' : 'icon-action ui-control'"
    :aria-label="$t('nodeShare.title')"
    :text="$t('nodeShare.title')"
    @click.stop="$emit('click')"
  >
    <ShareIcon
      class="size-4"
      aria-hidden="true"
    />
  </TooltipTarget>
</template>
