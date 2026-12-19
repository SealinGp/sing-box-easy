<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ viewKey: string; fill?: boolean }>()
const stack = ref<HTMLElement | null>(null)

function beforeLeave(element: Element) {
  element.setAttribute('inert', '')
  if (stack.value) {
    stack.value.style.minHeight = `${stack.value.getBoundingClientRect().height}px`
  }
}
function entered() {
  stack.value?.style.removeProperty('min-height')
}
</script>

<template>
  <div
    ref="stack"
    class="ui-page-stack"
    :class="{ 'ui-page-fill': fill }"
  >
    <!-- Out, then in (.ui-swap-* in style/motion.css): both views share one
         grid cell and the new one mounts at once, so its data requests start
         immediately, but it stays invisible until the old view has faded out.
         The height guard keeps loading content stable. -->
    <Transition
      name="ui-swap"
      @before-leave="beforeLeave"
      @after-enter="entered"
      @enter-cancelled="entered"
    >
      <div
        :key="viewKey"
        class="ui-page-view"
      >
        <slot />
      </div>
    </Transition>
  </div>
</template>
