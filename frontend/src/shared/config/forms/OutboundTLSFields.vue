<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDownIcon } from '@heroicons/vue/24/outline'
import FieldSwitch from '../../ui/FieldSwitch.vue'
import Input from '../../ui/Input.vue'
import ChipsField from '../../ui/ChipsField.vue'
import JsonField from '../../ui/JsonField.vue'
import { withoutField } from '../../../schemas/optionSchema'

const props = defineProps<{ value: unknown }>()
const emit = defineEmits<{ change: [value: unknown] }>()
const { t } = useI18n()
const id = useId()
const tls = computed(() => asRecord(props.value))
const utls = computed(() => asRecord(tls.value.utls))
const alpn = computed(() => {
  const value = tls.value.alpn
  return Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : []
})
function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
function put(key: string, value: unknown) {
  emit(
    'change',
    value === '' || value === undefined
      ? withoutField(tls.value, key)
      : { ...tls.value, [key]: value },
  )
}
function toggle(key: string, value: boolean) {
  if (key === 'utls') put('utls', { ...utls.value, enabled: value })
  else put(key, value)
}
function changeFingerprint(value: string | number) {
  put(
    'utls',
    value ? { ...utls.value, fingerprint: value } : withoutField(utls.value, 'fingerprint'),
  )
}
</script>
<template>
  <div class="grid min-w-0 gap-3">
    <FieldSwitch
      :field="{ key: id + 'tls', label: t('editor.enabled') }"
      :enabled="tls.enabled === true"
      @edit="(_, v) => toggle('enabled', v)"
    />
    <template v-if="tls.enabled === true">
      <Input
        :label="t('editor.serverName')"
        :model-value="String(tls.server_name ?? '')"
        placeholder="example.com"
        @update:model-value="put('server_name', $event)"
      />
      <ChipsField
        label="ALPN"
        :placeholder="alpn.length ? '' : 'h2, http/1.1'"
        :model-value="alpn"
        @update:model-value="put('alpn', $event.length ? $event : undefined)"
      />
      <FieldSwitch
        :field="{ key: id + 'utls', label: t('editor.fingerprint') }"
        :enabled="utls.enabled === true"
        @edit="(_, v) => toggle('utls', v)"
      />
      <Input
        v-if="utls.enabled === true"
        :label="t('editor.fingerprintName')"
        :model-value="String(utls.fingerprint ?? '')"
        placeholder="chrome"
        @update:model-value="changeFingerprint"
      />
      <FieldSwitch
        :field="{ key: id + 'insecure', label: t('editor.insecure') }"
        :enabled="tls.insecure === true"
        @edit="(_, v) => toggle('insecure', v)"
      />
      <p
        v-if="tls.insecure === true"
        role="alert"
        class="text-sm text-danger"
      >
        {{ t('editor.insecureWarning') }}
      </p>
    </template>
    <details
      class="group"
      :open="!!value && value !== tls"
    >
      <summary
        class="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-primary"
      >
        <ChevronDownIcon
          class="size-4 group-open:rotate-180"
          aria-hidden="true"
        />
        {{ t('editor.raw') }}
      </summary>
      <JsonField
        :model-value="value"
        object-only
        :aria-label="t('editor.raw')"
        @update:model-value="emit('change', $event)"
      />
    </details>
  </div>
</template>
