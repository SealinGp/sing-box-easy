<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ collapsed: [] }>()
const expanded = ref(false)
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
let frame = 0
const fold = ref<HTMLElement>()
let revision = 0

async function update() {
  const current = ++revision
  cancelAnimationFrame(frame)
  expanded.value = props.open
  if (props.open) return

  // A hidden fold or an interrupted first paint may have no transition at all.
  await nextTick()
  if (current !== revision) return
  const transitions = fold.value?.getAnimations() ?? []
  await Promise.allSettled(transitions.map((transition) => transition.finished))
  if (current === revision && !props.open) emit('collapsed')
}
watch(() => props.open, update)
onMounted(() => {
  if (reduced.matches) {
    update()
    return
  }
  // Paint the collapsed grid before expanding. Subsequent reversals retarget
  // the existing CSS transition, without a timer or remounting the details.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(update)
  })
})
reduced.addEventListener('change', update)
onBeforeUnmount(() => {
  revision++
  cancelAnimationFrame(frame)
  reduced.removeEventListener('change', update)
})
</script>

<template>
  <div
    ref="fold"
    class="connection-detail-fold grid transition-[grid-template-rows,opacity] duration-[var(--motion-panel),var(--motion-feedback)] ease-[var(--motion-continuous)] motion-reduce:transition-none"
    :class="expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'"
    :inert="!open"
    :aria-hidden="!open"
  >
    <div class="min-h-0 overflow-clip"><slot /></div>
  </div>
</template>
