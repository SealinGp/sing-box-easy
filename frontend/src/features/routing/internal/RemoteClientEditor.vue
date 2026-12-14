<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { changes, type Options, type ChangeStatus } from '../../../shared/config/downloads/client'
import { applyClient, type ClientMode } from '../../../shared/config/downloads/model'
import type { RuleSet } from '../../../shared/config/routeConfig'
import ChangeForm from '../../../shared/config/downloads/ChangeForm.vue'
import Select from '../../../shared/ui/volt/Select.vue'
import Button from '../../../shared/ui/Button.vue'
import Alert from '../../../shared/ui/Alert.vue'

const props = defineProps<{ draft: RuleSet; original?: RuleSet }>()
const emit = defineEmits<{ blocked: [value: boolean]; busy: [value: boolean] }>()
const { t } = useI18n()
const original = { ...props.original } as RuleSet
// A reopened draft can already have a different client from the saved set.
const { http_client: client, download_detour: legacyDetour } = props.draft
const initial = typeof client === 'object' && !Object.keys(client ?? {}).length ? undefined : client
const conflict =
  !!original.download_detour &&
  !!original.http_client &&
  (typeof original.http_client === 'string' || Object.keys(original.http_client).length > 0)
const mode = ref<ClientMode>(
  legacyDetour
    ? 'keep'
    : typeof initial === 'string'
      ? 'existing'
      : initial
        ? 'inline'
        : props.original
          ? 'default'
          : 'inline',
)
const name = ref(typeof initial === 'string' ? initial : '')
const detour = ref(typeof initial === 'object' ? (initial?.detour ?? '') : '')
const options = ref<Options>()
const error = ref(false)
const creating = ref(false)
const search = ref('')
const picker = ref<InstanceType<typeof Select>>()
const anchor = ref<HTMLElement>()
const created = ref<number>()
let generation = 0
const modes = computed(() => {
  const list: ClientMode[] = ['inline', 'existing', 'default']
  if (original.download_detour) list.unshift('keep')
  return list.map((value) => ({ value, label: t('downloads.mode.' + value) }))
})
const targets = computed(() => [
  { value: '', label: t('downloads.direct') },
  ...(options.value?.targets ?? [])
    .filter((o) => !o.bare)
    .map((o) => ({ value: o.tag, label: o.tag + ' · ' + o.type })),
])
const reference = computed(() =>
  mode.value === 'existing' ? name.value : mode.value === 'default' ? options.value?.default : '',
)
const resolved = computed(() => options.value?.clients.find((c) => c.tag === reference.value))
const path = computed(() => (mode.value === 'inline' ? detour.value : resolved.value?.detour))
const selected = computed(() => options.value?.targets.find((o) => o.tag === path.value))
const invalid = computed(() => {
  if (!options.value || error.value) return true
  if (mode.value === 'keep') return conflict
  if ((mode.value === 'existing' || reference.value) && !resolved.value) return true
  return !!path.value && (!selected.value || selected.value.bare)
})
watch([invalid, creating], () => emit('blocked', invalid.value || creating.value), {
  immediate: true,
})
function update() {
  applyClient(props.draft, original, mode.value, name.value, detour.value)
}
watch([mode, name, detour], update, { flush: 'sync' })
async function refresh(first = false) {
  const request = ++generation
  try {
    const result = await changes.options()
    if (request !== generation) return
    options.value = result
    error.value = false
    if (first) {
      const legacy = result.targets.find((o) => o.tag === original.download_detour)
      if (!initial && legacyDetour && !legacy?.bare) detour.value = legacyDetour
      if (!props.original && !initial) {
        if (result.default) mode.value = 'default'
        update()
      }
    }
  } catch {
    if (request === generation) error.value = true
  }
}
function preventImplicitSubmit(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) event.preventDefault()
}
async function create() {
  await picker.value?.hideAndWait()
  creating.value = true
}
async function close() {
  creating.value = false
  await nextTick()
  anchor.value?.querySelector<HTMLElement>('[role=combobox]')?.focus()
}
async function saved(status: ChangeStatus, tag: string) {
  created.value = status.backup
  await refresh()
  name.value = tag
  await close()
}
onMounted(() => void refresh(true))
</script>
<template>
  <div class="space-y-2 text-sm">
    <Alert
      v-if="error"
      type="error"
    >
      {{ t('downloads.errors.unavailable') }}
      <Button
        size="sm"
        @click="refresh(!options)"
      >
        {{ t('compatibility.refresh') }}
      </Button>
    </Alert>
    <label class="block space-y-1">
      <span class="block font-medium">{{ t('downloads.client') }}</span>
      <Select
        v-model="mode"
        :aria-label="t('downloads.client')"
        class="w-full"
        :options="modes"
        option-label="label"
        option-value="value"
        :disabled="!options || creating"
      />
    </label>
    <template v-if="mode === 'existing'">
      <div ref="anchor">
        <Select
          ref="picker"
          v-model="name"
          class="w-full"
          :aria-label="t('downloads.name')"
          :placeholder="t('downloads.name')"
          :options="options?.clients ?? []"
          option-label="tag"
          option-value="tag"
          :disabled="creating"
          filter
          @filter="search = $event.value"
          @before-show="refresh()"
        >
          <template
            v-if="options?.can_write"
            #footer
          >
            <Button
              variant="ghost"
              size="sm"
              @click="create"
            >
              {{ t('downloads.create') }}
            </Button>
          </template>
        </Select>
      </div>
      <Button
        v-if="options?.can_write && !creating"
        variant="secondary"
        size="sm"
        @click="create"
      >
        {{ t('downloads.create') }}
      </Button>
      <div
        v-if="creating && options"
        class="space-y-2 rounded-control border border-border p-3"
        @keydown.enter="preventImplicitSubmit"
      >
        <h4 class="font-semibold">{{ t('downloads.create') }}</h4>
        <ChangeForm
          :key="options.revision"
          :options="options"
          :initial-name="search"
          create-only
          @busy="emit('busy', $event)"
          @saved="saved"
          @cancel="close"
          @reload="refresh()"
        />
      </div>
      <p
        v-if="created"
        role="status"
        class="text-xs text-text-secondary"
      >
        {{ t('downloads.created', { id: created }) }}
      </p>
    </template>
    <template v-else-if="mode === 'inline'">
      <label class="block space-y-1">
        <span class="block font-medium">{{ t('downloads.path') }}</span>
        <Select
          v-model="detour"
          class="w-full"
          :aria-label="t('downloads.path')"
          :options="targets"
          option-label="label"
          option-value="value"
          filter
          @before-show="refresh()"
        />
      </label>
    </template>
    <p
      v-else-if="mode === 'keep'"
      class="text-xs"
      :class="conflict ? 'text-danger' : 'text-text-secondary'"
    >
      {{ original.download_detour }} ·
      {{ t(conflict ? 'downloads.errors.conflict' : 'downloads.keep') }}
    </p>
    <p
      v-else-if="options && !reference"
      class="text-xs text-text-secondary"
    >
      {{ t('downloads.implicit') }}
    </p>
    <p
      v-if="invalid && options && !error && !creating && mode !== 'keep'"
      class="text-xs text-danger"
      role="alert"
    >
      {{ t(path ? 'downloads.errors.bare_detour' : 'downloads.errors.missing_client') }}
    </p>
    <p
      v-else-if="resolved && !creating"
      class="break-all text-xs text-text-secondary"
    >
      {{ resolved.tag }} → {{ resolved.detour || t('downloads.direct') }}
    </p>
    <p
      v-if="!creating && (selected?.type === 'selector' || selected?.type === 'urltest')"
      class="text-xs text-text-secondary"
    >
      {{ t('downloads.groups') }}
    </p>
    <code
      v-if="!creating && mode !== 'keep' && mode !== 'default'"
      class="block break-all rounded-control bg-bg-tertiary p-2 text-xs"
    >
      http_client ·
      {{
        typeof draft.http_client === 'string'
          ? draft.http_client
          : draft.http_client
            ? JSON.stringify({ engine: draft.http_client.engine, detour: draft.http_client.detour })
            : t('downloads.mode.default')
      }}
    </code>
  </div>
</template>
