<script setup lang="ts">
import { CheckIcon } from '@heroicons/vue/24/outline'
defineProps<{ field: { key: string; label: string }; enabled: boolean }>()
const emit = defineEmits<{ edit: [key: string, enabled: boolean] }>()
</script>
<template>
  <div class="flex items-center justify-between gap-2">
    <label
      :for="field.key"
      class="flex-1 cursor-pointer text-base font-medium"
    >
      {{ field.label }}
    </label>
    <button
      type="button"
      role="switch"
      :id="field.key"
      :aria-label="field.label"
      :aria-checked="enabled"
      @click="emit('edit', field.key, !enabled)"
      class="group inline-flex h-9 w-11 shrink-0 cursor-pointer items-center justify-end rounded-control focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span
        class="flex h-6 w-11 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none"
        :class="enabled ? 'bg-primary' : 'bg-border-dark'"
      >
        <span
          class="grid size-5 place-items-center rounded-full bg-white text-primary-700 shadow-sm transition-transform motion-reduce:transition-none"
          :class="enabled ? 'translate-x-5' : ''"
        >
          <CheckIcon
            v-if="enabled"
            class="size-3.5"
            stroke-width="3"
            aria-hidden="true"
          />
        </span>
      </span>
    </button>
  </div>
</template>
