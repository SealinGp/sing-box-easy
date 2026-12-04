<script setup lang="ts">
import { ref } from 'vue'
import Tooltip from '../shared/ui/Tooltip.vue'
const content = ref<HTMLElement>()
const text = ref('')
function read() {
  text.value = content.value?.innerText.trim() ?? ''
  return text.value.length > 0
}
</script>
<template>
  <Tooltip :should-show="read">
    <template #default="{ describedBy }">
      <div
        ref="content"
        class="collection-cell-content max-h-7 truncate focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 [&>.flex-col]:flex [&>.flex-col]:flex-row [&>.flex-col]:flex-nowrap [&>.flex-col>:not(:first-child)]:hidden"
        tabindex="0"
        :aria-describedby="describedBy"
        @mouseenter="read"
        @focusin="read"
        @click="read"
      >
        <slot />
      </div>
    </template>
    <template #content>
      <span class="whitespace-pre-wrap">{{ text }}</span>
    </template>
  </Tooltip>
</template>
