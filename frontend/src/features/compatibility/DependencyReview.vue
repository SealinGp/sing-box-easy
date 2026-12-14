<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  changes,
  type Options,
  type EntityKind,
  type Impact,
  type Preview,
  type ChangeStatus,
} from '../../shared/config/downloads/client'
import { coreProfile } from '../../shared/config/coreProfile'
import Button from '../../shared/ui/Button.vue'
import Select from '../../shared/ui/volt/Select.vue'
import Input from '../../shared/ui/Input.vue'
import Alert from '../../shared/ui/Alert.vue'
import Card from '../../shared/ui/Card.vue'

const props = defineProps<{ options: Options; allowSave: boolean }>()
const emit = defineEmits<{ saved: [status: ChangeStatus]; reload: [] }>()
const { t, te } = useI18n()
const kind = ref<EntityKind>('outbound')
const tag = ref('')
const name = ref('')
const editing = ref(false)
const busy = ref(false)
const loading = ref(false)
const error = ref('')
const impact = ref<Impact>()
const preview = ref<Preview>()
const kinds = computed(() =>
  ['outbound', 'inbound', 'dns'].map((value) => ({ value, label: t('lifecycle.' + value) })),
)
const tags = computed(() => props.options.entities?.[kind.value] ?? [])
const invalid = computed(
  () => !name.value.trim() || tags.value.includes(name.value.trim()) || name.value.includes(' | '),
)
let generation = 0
function reload() {
  tag.value = ''
  emit('reload')
}
function reset() {
  name.value = ''
  editing.value = false
  error.value = ''
  preview.value = undefined
}
function fail(e: unknown) {
  const code = e instanceof Error ? e.message : ''
  error.value = t(
    te('lifecycle.' + code)
      ? 'lifecycle.' + code
      : te('downloads.errors.' + code)
        ? 'downloads.errors.' + code
        : 'downloads.errors.unavailable',
  )
}
watch(kind, () => {
  tag.value = ''
})
watch([tag, kind], async () => {
  const request = ++generation
  reset()
  impact.value = undefined
  loading.value = !!tag.value
  if (!tag.value) return
  try {
    const value = await changes.impact(kind.value, tag.value)
    if (request !== generation) return
    if (value.revision !== props.options.revision) throw new Error('stale')
    impact.value = value
  } catch (e) {
    if (request === generation) fail(e)
  } finally {
    if (request === generation) loading.value = false
  }
})
watch(name, () => {
  preview.value = undefined
  error.value = ''
})
async function submit() {
  if (invalid.value || busy.value || !props.allowSave || !impact.value) return
  busy.value = true
  error.value = ''
  try {
    if (!preview.value) {
      preview.value = await changes.preview({
        mode: 'rename',
        kind: kind.value,
        source: tag.value,
        name: name.value.trim(),
        revision: impact.value.revision,
        detour: '',
      })
      return
    }
    if (!preview.value.id) return
    const result = await changes.commit(preview.value.id, false)
    reset()
    emit('saved', result)
    void coreProfile.refresh()
  } catch (e) {
    preview.value = undefined
    fail(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Card class="space-y-3 text-sm">
    <h3 class="text-base font-semibold">{{ t('lifecycle.dependencies') }}</h3>
    <div class="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <Select
        v-model="kind"
        option-label="label"
        option-value="value"
        :options="kinds"
        :aria-label="t('lifecycle.kind')"
        :disabled="busy"
      />
      <Select
        v-model="tag"
        :options="tags"
        :aria-label="t('lifecycle.choose')"
        :placeholder="t('lifecycle.choose')"
        :disabled="busy"
        filter
      />
    </div>
    <p
      v-if="loading"
      role="status"
    >
      {{ t('common.loading') }}
    </p>
    <template v-if="impact">
      <p class="font-medium">{{ t('lifecycle.consumers', { count: impact.consumers.length }) }}</p>
      <ul
        v-if="impact.consumers.length"
        class="max-h-56 divide-y divide-border overflow-auto"
      >
        <li
          v-for="r in impact.consumers"
          :key="r.path"
          class="flex flex-wrap justify-between gap-2 break-all py-1.5"
        >
          <code>{{ r.path }}</code>
          <span class="text-text-secondary">
            {{ r.target.tag }} {{ r.implicit ? '· ' + t('lifecycle.implicit') : '' }}
          </span>
        </li>
      </ul>
      <Alert
        v-if="impact.owners.length"
        type="warning"
      >
        {{ t('lifecycle.managed') }} {{ impact.owners.join(', ') }}
      </Alert>
      <Alert
        v-else-if="impact.opaque"
        type="warning"
      >
        {{ t('lifecycle.opaque_reference') }}
      </Alert>
      <template v-else-if="allowSave && options.can_write">
        <Button
          v-if="!editing"
          size="sm"
          variant="secondary"
          @click="editing = true"
        >
          {{ t('lifecycle.rename') }}
        </Button>
        <div
          v-else
          class="space-y-3"
        >
          <Input
            v-model="name"
            :label="t('lifecycle.newName')"
            :disabled="busy"
            :error="name && invalid ? t('lifecycle.invalid_rename') : undefined"
          />
          <div
            v-if="preview"
            class="space-y-2"
          >
            <p>
              {{ t('downloads.checked', { version: preview.version, warnings: preview.warnings }) }}
            </p>
            <ul
              class="max-h-52 overflow-auto break-all rounded-control bg-bg-tertiary p-3 font-mono text-xs"
            >
              <li
                v-for="edit in preview.edits"
                :key="edit.path"
              >
                {{ edit.path }} · {{ tag }} → {{ name.trim() }}
              </li>
            </ul>
            <p
              v-for="(selected, group) in preview.selected"
              :key="group"
            >
              {{ group }} → {{ selected }}
            </p>
            <p>{{ t('downloads.saveHint') }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <Button
              size="sm"
              :disabled="invalid"
              :loading="busy"
              @click="submit"
            >
              {{ t(preview ? 'downloads.commit' : 'downloads.preview') }}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              :disabled="busy"
              @click="reset"
            >
              {{ t('common.cancel') }}
            </Button>
          </div>
        </div>
      </template>
    </template>
    <Alert
      v-if="error"
      type="error"
    >
      {{ error }}
      <Button
        size="sm"
        variant="secondary"
        @click="reload"
      >
        {{ t('compatibility.refresh') }}
      </Button>
    </Alert>
  </Card>
</template>
