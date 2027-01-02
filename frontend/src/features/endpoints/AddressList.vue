<script setup lang="ts">
import { ref, watch } from 'vue'
import Input from '../../shared/ui/Input.vue'
import { lines, parseList } from './form'
const props = defineProps<{ value?: string | string[]; label: string; placeholder?: string }>()
const emit = defineEmits<{ change: [value: string[]] }>()
const text = ref(lines(props.value))
watch(
  () => props.value,
  (v) => {
    if (parseList(text.value).join(', ') !== lines(v)) text.value = lines(v)
  },
)
function change(v: string | number) {
  text.value = String(v)
  emit('change', parseList(v))
}
</script>
<template>
  <Input
    :label="label"
    :placeholder="placeholder"
    :model-value="text"
    @update:model-value="change"
  />
</template>
