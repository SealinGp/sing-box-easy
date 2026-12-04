<script setup lang="ts">
defineProps<{ visible: boolean; device: string }>()
</script>

<template>
  <Transition
    enter-active-class="transition-[grid-template-rows,opacity] duration-[var(--motion-panel)] ease-[var(--motion-enter)] motion-reduce:transition-none"
    leave-active-class="pointer-events-none transition-[grid-template-rows,opacity] duration-[var(--motion-exit-duration)] ease-[var(--motion-exit)] motion-reduce:transition-none"
    enter-from-class="grid-rows-[0fr]! opacity-0"
    leave-to-class="grid-rows-[0fr]! opacity-0"
  >
    <div
      v-if="visible"
      class="grid grid-rows-[1fr]"
    >
      <div class="relative min-h-0 overflow-clip">
        <Transition
          name="ui-field"
          leave-active-class="hidden"
        >
          <div :key="device"><slot /></div>
        </Transition>
      </div>
    </div>
  </Transition>
</template>
