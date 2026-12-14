<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { changes, type Options, type Mode, type Preview, type ChangeStatus } from './client'
import { suggestName, previewText } from './model'
import { coreProfile } from '../coreProfile'
import Select from '../../ui/volt/Select.vue'
import Button from '../../ui/Button.vue'
import Input from '../../ui/Input.vue'
import Alert from '../../ui/Alert.vue'
const props = defineProps<{ options: Options; createOnly?: boolean }>()
const emit = defineEmits<{
  saved: [status: ChangeStatus, tag: string]
  cancel: []
  reload: []
  busy: [value: boolean]
}>()
const { t, te } = useI18n()
const source = ref(props.options.groups[0]?.source ?? '')
const mode = ref<Mode>(props.createOnly ? 'client' : 'create')
const existing = ref('')
const detour = defineModel<string>('detour', { default: '' })
const accepted = ref(false)
const review = ref<Preview>()
const busy = ref(false)
const error = ref('')
const modes = computed(() =>
  ['create', 'inline', 'existing'].map((value) => ({ value, label: t('downloads.mode.' + value) })),
)
const groups = computed(() =>
  props.options.groups.map((g) => ({
    value: g.source,
    label: g.source + ' · ' + t('compatibility.paths', { count: g.count }),
  })),
)
const targets = computed(() => [
  { value: '', label: t('downloads.direct') },
  ...props.options.targets
    .filter((o) => !o.bare)
    .map((o) => ({ value: o.tag, label: o.tag + ' · ' + o.type })),
])
const target = computed(() => props.options.targets.find((o) => o.tag === source.value))
const suggestion = computed(() =>
  suggestName(props.options.clients, props.createOnly ? !!detour.value : !target.value?.bare),
)
// A rule-set editor owns the in-progress client fields across remounts.
const name = defineModel<string>('name', { default: '' })
if (!props.createOnly) name.value = suggestion.value
watch(suggestion, (next, old) => {
  if (name.value === old) name.value = next
})
const matching = computed(() =>
  props.options.clients.filter(
    (c) => (c.detour ?? '') === (target.value?.bare ? '' : source.value),
  ),
)
const draft = computed(() => ({
  revision: props.options.revision,
  mode: mode.value,
  source: props.createOnly ? '' : source.value,
  name: mode.value === 'existing' ? existing.value : name.value.trim(),
  detour: props.createOnly ? detour.value : '',
}))
const invalid = computed(() => {
  if (mode.value === 'inline') return ''
  if (mode.value === 'existing')
    return matching.value.some((c) => c.tag === existing.value) ? '' : 'missing_client'
  if (!name.value.trim() || name.value.trim().length > 128) return 'invalid_client'
  return props.options.clients.some((c) => c.tag === name.value.trim()) ? 'client_taken' : ''
})
watch(
  draft,
  () => {
    review.value = undefined
    error.value = ''
    accepted.value = false
  },
  { flush: 'sync' },
)
watch(source, () => {
  existing.value = ''
})
async function submit() {
  if (busy.value || invalid.value) return
  busy.value = true
  emit('busy', true)
  error.value = ''
  try {
    const plan = review.value
    if (!plan) {
      const input = draft.value
      const result = await changes.preview(input)
      if (input === draft.value) review.value = result
    } else if (plan.id && props.options.can_write) {
      const saved = await changes.commit(plan.id, accepted.value)
      void coreProfile.refresh()
      emit('saved', saved, plan.client.tag)
    }
  } catch (e) {
    review.value = undefined
    accepted.value = false
    const message = e instanceof Error ? e.message : ''
    error.value = te('downloads.errors.' + message) ? message : 'unavailable'
  } finally {
    busy.value = false
    emit('busy', false)
  }
}
</script>

<template>
  <div
    class="min-w-0 space-y-3 text-sm text-text-primary"
    :aria-busy="busy"
  >
    <div
      class="grid gap-3"
      :class="{ 'md:grid-cols-2': !createOnly }"
    >
      <template v-if="!createOnly">
        <label class="space-y-1">
          <span class="block">{{ t('downloads.source') }}</span>
          <Select
            v-model="source"
            :aria-label="t('downloads.source')"
            :options="groups"
            option-label="label"
            option-value="value"
            class="w-full"
            :disabled="busy"
          />
        </label>
        <label class="space-y-1">
          <span class="block">{{ t('downloads.method') }}</span>
          <Select
            v-model="mode"
            :aria-label="t('downloads.method')"
            :options="modes"
            option-label="label"
            option-value="value"
            class="w-full"
            :disabled="busy"
          />
        </label>
      </template>
      <Input
        v-if="mode === 'create' || createOnly"
        v-model="name"
        :disabled="busy"
        :label="t('downloads.name')"
        :error="invalid ? t('downloads.errors.' + invalid) : undefined"
      />
      <label
        v-if="createOnly"
        class="space-y-1"
      >
        <span class="block">{{ t('downloads.path') }}</span>
        <Select
          v-model="detour"
          :aria-label="t('downloads.path')"
          :options="targets"
          option-label="label"
          option-value="value"
          class="w-full"
          :disabled="busy"
          filter
        />
      </label>
      <label
        v-else-if="mode === 'existing'"
        class="space-y-1"
      >
        <span class="block">{{ t('downloads.client') }}</span>
        <Select
          v-model="existing"
          :aria-label="t('downloads.client')"
          :options="matching"
          option-label="tag"
          option-value="tag"
          class="w-full"
          :disabled="busy"
          filter
        />
        <span
          v-if="invalid"
          class="text-xs text-danger"
        >
          {{ t('downloads.errors.missing_client') }}
        </span>
      </label>
    </div>
    <Alert
      v-if="error"
      type="error"
    >
      {{ t('downloads.errors.' + error) }}
      <Button
        variant="secondary"
        size="sm"
        @click="emit('reload')"
      >
        {{ t('compatibility.refresh') }}
      </Button>
    </Alert>
    <div
      v-if="review"
      class="min-w-0 space-y-3"
    >
      <p v-if="!review.id">{{ t('downloads.noChanges') }}</p>
      <template v-else>
        <p class="font-medium">
          {{ t('downloads.checked', { version: review.version, warnings: review.warnings }) }}
        </p>
        <p>{{ t('downloads.path') }} · {{ review.client.detour || t('downloads.direct') }}</p>
        <Alert
          v-if="review.groups?.length"
          type="warning"
        >
          {{ t('downloads.groups') }}
          <span
            v-for="group in review.groups"
            :key="group"
            class="block break-all"
          >
            {{ group }} → {{ review.selected?.[group] || t('compatibility.unknown') }}
          </span>
        </Alert>
        <Alert
          v-if="review.new_default"
          type="warning"
        >
          {{ t('downloads.defaultImpact', { tag: review.client.tag }) }}
          <ul
            v-if="review.inherited?.length"
            class="my-2 max-h-28 overflow-auto break-all font-mono text-xs"
          >
            <li
              v-for="path in review.inherited"
              :key="path"
            >
              {{ path }}
            </li>
          </ul>
          <label class="mt-2 flex items-center gap-2 font-medium">
            <input
              v-model="accepted"
              type="checkbox"
              :disabled="busy"
              class="size-4 accent-primary"
            />
            {{ t('downloads.accept') }}
          </label>
        </Alert>
        <details v-if="review.edits.length">
          <summary class="cursor-pointer font-medium">
            {{ t('downloads.consumers', { count: review.edits.length }) }}
          </summary>
          <ul class="max-h-56 divide-y divide-border overflow-auto">
            <li
              v-for="edit in review.edits"
              :key="edit.path"
              class="break-all py-2"
            >
              <span>{{ edit.tags.join(', ') }}</span>
              <code class="block text-xs text-text-secondary">{{ edit.path }}</code>
              <code
                v-for="path in edit.consumers"
                :key="path"
                class="block text-xs text-text-secondary"
              >
                ↳ {{ path }}
              </code>
            </li>
          </ul>
        </details>
        <pre
          tabindex="0"
          class="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-control bg-bg-tertiary p-3 font-mono text-xs"
          >{{ previewText(review) }}</pre
        >
        <p class="text-xs text-text-secondary">{{ t('downloads.saveHint') }}</p>
      </template>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="!review"
        :loading="busy"
        :disabled="!!invalid"
        size="sm"
        @click="submit"
      >
        {{ t('downloads.preview') }}
      </Button>
      <Button
        v-else-if="review.id && options.can_write"
        :loading="busy"
        :disabled="review.new_default && !accepted"
        size="sm"
        @click="submit"
      >
        {{ t('downloads.commit') }}
      </Button>
      <Button
        variant="secondary"
        :disabled="busy"
        size="sm"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </Button>
    </div>
  </div>
</template>
