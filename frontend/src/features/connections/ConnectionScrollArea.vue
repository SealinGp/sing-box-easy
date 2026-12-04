<script setup lang="ts">
import { vScrollActivity } from '../../directives/scrollActivity'
</script>
<template>
  <div
    v-scroll-activity
    class="scroll-activity mt-1.5 max-h-64 overflow-y-auto rounded border border-border [&_.flow-line]:min-h-7 [&_.flow-line]:px-2 [&_.flow-line]:py-0.5 [&_.flow-line]:text-[11px]"
  >
    <slot />
  </div>
</template>
