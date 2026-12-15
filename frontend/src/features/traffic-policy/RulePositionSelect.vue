<script setup lang="ts">
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Select from '../../shared/ui/volt/Select.vue'

const props = defineProps<{
  placement: {
    options: { value: number; rule: Record<string, unknown>; name?: string }[]
    end: number
  }
  label: string
}>()
const model = defineModel<number>({ required: true })
const { t } = useI18n()
function describe(rule: Record<string, unknown>) {
  const destination = rule.outbound ?? rule.server ?? rule.action ?? ''
  const conditions = Object.entries(rule)
    .filter(([key]) => !['outbound', 'server', 'action', 'tag', 'type'].includes(key))
    .map(
      ([key, value]) =>
        `${key} ∈ ${Array.isArray(value) ? value.map((v) => (typeof v === 'object' ? JSON.stringify(v) : v)).join(', ') : typeof value === 'object' ? JSON.stringify(value) : value}`,
    )
    .join(' · ')
  return [rule.tag, conditions || t('managed.allTraffic'), destination && `→ ${destination}`]
    .filter(Boolean)
    .join(' · ')
}
const options = computed(() => [
  ...props.placement.options.map(({ rule, value, name }) => ({
    value,
    label: t('managed.beforeRule', { rule: name || describe(rule) }),
  })),
  { value: props.placement.end, label: t('managed.afterAllRules') },
])
</script>

<template>
  <div class="min-w-0 space-y-2">
    <div class="flex items-center gap-1 text-sm font-medium">
      {{ label }}
      <FieldHelp
        :label="label"
        :text="t('managed.editing.order')"
      />
    </div>
    <Select
      v-model="model"
      :options="options"
      option-label="label"
      option-value="value"
      filter
      :aria-label="label"
      class="w-full"
      :filter-placeholder="t('common.search')"
    >
      <template #option="{ option }">
        <span class="max-w-[min(70vw,40rem)] whitespace-normal break-words text-xs">
          {{ option.label }}
        </span>
      </template>
      <template #value="{ value }">
        <span class="block whitespace-normal break-words text-xs">
          {{ options.find((option) => option.value === value)?.label }}
        </span>
      </template>
    </Select>
  </div>
</template>
