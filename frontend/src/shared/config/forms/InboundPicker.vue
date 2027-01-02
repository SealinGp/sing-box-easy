<script setup lang="ts">
/**
 * Picks inbounds by tag: one for a listen `detour`, several for a rule's
 * `inbound` matcher. A matcher may also name an endpoint, because traffic that
 * an endpoint accepts carries the endpoint's tag.
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfigCatalog } from '../catalog'
import { FILTER_THRESHOLD } from '../../ui/selectFilter'
import { MultiSelect, Select } from '../../ui/volt'
import { inboundOptions, type TagOption } from '../inboundOptions'

const props = defineProps<{
  value: unknown
  multiple?: boolean
  /** Tag of the inbound being edited, which cannot detour to itself. */
  self?: unknown
  disabled?: boolean
}>()
const emit = defineEmits<{ change: [value: unknown] }>()
const { t } = useI18n()
import { useEndpointActions } from '../endpointActions'
const actions = useEndpointActions()
function created(tag: string) {
  loaded.value = [...loaded.value, { value: tag, label: tag }]
  emit('change', [...selected.value, tag])
}
const catalog = useConfigCatalog()
const loaded = ref<TagOption[]>([])
const loading = ref(true)
const failed = ref(false)

const selected = computed(() => {
  const values = Array.isArray(props.value) ? props.value : [props.value]
  return values.filter((tag): tag is string => typeof tag === 'string' && tag !== '')
})
// A tag that no longer exists stays visible. Hiding it would drop it on save.
const options = computed(() => {
  const known = new Set(loaded.value.map((option) => option.value))
  const unknown = [...new Set(selected.value)].filter((tag) => !known.has(tag))
  const verified = !loading.value && !failed.value
  return [
    ...loaded.value,
    ...unknown.map((tag) => ({
      value: tag,
      label: verified ? t('common.missingTag', { tag }) : tag,
    })),
  ]
})

onMounted(async () => {
  try {
    const [inbounds] = await Promise.all([
      catalog.readInbounds(),
      props.multiple && !catalog.outbounds.value.length ? catalog.fetchOutbounds() : undefined,
    ])
    loaded.value = inboundOptions(inbounds ?? [], {
      injectableOnly: !props.multiple,
      exclude: props.self,
      endpoints: props.multiple ? catalog.endpoints.value : [],
      endpointLabel: (tag, type) => t('common.endpointTag', { tag, type }),
    })
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <MultiSelect
    v-if="multiple"
    class="w-full"
    :model-value="selected"
    :options="options"
    option-label="label"
    option-value="value"
    display="chip"
    filter
    :filter-placeholder="t('common.search')"
    :empty-filter-message="t('common.noMatch')"
    :loading="loading"
    :disabled="disabled"
    :placeholder="t('route.rules.placeholders.inbound')"
    :empty-message="t('route.rules.inboundEmpty')"
    @update:model-value="
      (tags: unknown) => emit('change', Array.isArray(tags) && tags.length ? tags : undefined)
    "
  />
  <Select
    v-else
    class="w-full"
    :options="options"
    option-label="label"
    option-value="value"
    :model-value="value"
    :disabled="disabled"
    :filter="options.length >= FILTER_THRESHOLD"
    show-clear
    @update:model-value="(tag: string | null) => emit('change', tag || undefined)"
  />
  <button
    v-if="multiple && !disabled && actions?.admin.value"
    type="button"
    class="py-1 text-xs text-primary"
    @click="actions.create(created)"
  >
    + {{ t('ep.create') }}
  </button>
</template>
