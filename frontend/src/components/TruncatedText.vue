<script setup lang="ts">
import { ref } from 'vue'
import Tooltip from '../shared/ui/Tooltip.vue'
defineProps<{ text: string }>()
const anchor = ref<HTMLElement>()
function overflows() {
  return !!anchor.value && anchor.value.scrollWidth > anchor.value.clientWidth
}
</script>
<template>
  <Tooltip :should-show="overflows">
    <template #default="{ describedBy }">
      <span
        ref="anchor"
        tabindex="0"
        class="truncated-text block max-w-full truncate focus-visible:outline-2 focus-visible:outline-primary-500 focus-visible:-outline-offset-2"
        :aria-describedby="describedBy"
      >
        {{ text }}
      </span>
    </template>
    <template #content>{{ text }}</template>
  </Tooltip>
</template>
