<script setup lang="ts">
/**
 * Inbound TLS: ready-made templates, generated key material and the raw JSON.
 * The JSON stays visible because it is the only editor for the rarer options.
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import Alert from '../../ui/Alert.vue'
import Button from '../../ui/Button.vue'
import CopyIcon from '../../ui/CopyIcon.vue'
import Input from '../../ui/Input.vue'
import JsonField from '../../ui/JsonField.vue'
import { useConfirm } from '../../ui/useConfirm'
import { useSingBoxVersion } from '../../system/useSingBoxVersion'
import { generateSecret, generateShortId, generateVmessUUID } from '../credentials'
import { keygen } from '../keygenClient'
import {
  DEFAULT_CERTIFICATE_NAME,
  acmeTLS,
  asDict,
  certificateTLS,
  filesTLS,
  firstText,
  realityTLS,
  serverDefaults,
  templatesFor,
  type Dict,
  type TLSTemplate,
} from '../inboundTLS'

const props = defineProps<{ value: unknown; record: Dict; disabled?: boolean }>()
const emit = defineEmits<{
  change: [value: unknown]
  /** Sibling fields that a template fills on an untouched form. */
  patch: [fields: Dict]
}>()
const { t } = useI18n()
const { confirm } = useConfirm()
const { singBoxVersion, ensureVersion } = useSingBoxVersion()

const busy = ref(false)
const error = ref('')
const publicKey = ref('')
// Remounts the JSON editor, so a template also replaces text that is invalid.
const applied = ref(0)

const templates = computed(() => templatesFor(props.record.type))
const tls = computed(() => asDict(props.value))
const reality = computed(() => asDict(tls.value.reality))
const usesReality = computed(() => reality.value.enabled === true)
const privateKey = computed(() => firstText(reality.value.private_key))
const usesPEM = computed(() => !usesReality.value && 'certificate' in tls.value)
const usesFiles = computed(() => !usesReality.value && 'certificate_path' in tls.value)
const acmeField = computed(() =>
  ['certificate_provider', 'acme'].find((key) => {
    const provider = asDict(tls.value[key])
    return key in tls.value && 'domain' in provider
  }),
)
const acme = computed(() => asDict(acmeField.value ? tls.value[acmeField.value] : undefined))

const put = (fields: Dict) => emit('change', { ...tls.value, ...fields })
const putReality = (fields: Dict) => put({ reality: { ...reality.value, ...fields } })
const putACME = (fields: Dict, siblings: Dict = {}) =>
  put({ ...siblings, [acmeField.value!]: { ...acme.value, ...fields } })

function changeSite(site: string | number) {
  put({
    server_name: site,
    reality: {
      ...reality.value,
      handshake: { server_port: 443, ...asDict(reality.value.handshake), server: site },
    },
  })
}
function changeDomain(domain: string | number) {
  putACME({ domain: domain ? [domain] : [] }, { server_name: domain })
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : t('inbounds.tls.failed')
  } finally {
    busy.value = false
  }
}

async function build(template: TLSTemplate): Promise<Dict> {
  const type = props.record.type
  switch (template) {
    case 'reality':
      return realityTLS((await keygen.reality()).private_key, generateShortId())
    case 'selfSigned': {
      const name = firstText(tls.value.server_name) || DEFAULT_CERTIFICATE_NAME
      return certificateTLS(type, name, await keygen.certificate(name))
    }
    case 'acme':
      await ensureVersion()
      return acmeTLS(type, singBoxVersion.value)
    case 'files':
      return filesTLS(type)
  }
}

async function apply(template: TLSTemplate) {
  if (Object.keys(tls.value).length && !(await confirm({ message: t('inbounds.tls.replace') })))
    return
  await run(async () => {
    const next = await build(template)
    const siblings = serverDefaults(props.record, template, {
      uuid: generateVmessUUID,
      secret: generateSecret,
    })
    emit('patch', { ...siblings, tls: next })
    applied.value++
  })
}

const regenerateKey = () =>
  run(async () => putReality({ private_key: (await keygen.reality()).private_key }))
const regenerateCertificate = () =>
  run(async () => {
    const { certificate, key } = await keygen.certificate(firstText(tls.value.server_name))
    put({ certificate, key })
  })

let request = 0
watch(
  privateKey,
  async (key) => {
    const current = ++request
    publicKey.value = ''
    if (!key) return
    try {
      const pair = await keygen.reality(key)
      if (current === request) publicKey.value = pair.public_key
    } catch {
      // A key that is still being typed has no public key to show.
    }
  },
  { immediate: true },
)
</script>

<template>
  <div class="grid min-w-0 gap-3">
    <div
      class="flex flex-wrap items-center gap-2"
      role="group"
      :aria-label="t('inbounds.tls.templates')"
    >
      <span class="text-xs text-text-secondary">{{ t('inbounds.tls.templates') }}</span>
      <Button
        v-for="template in templates"
        :key="template"
        type="button"
        size="sm"
        variant="secondary"
        :disabled="disabled || busy"
        :title="t(`inbounds.tls.hint.${template}`)"
        @click="apply(template)"
      >
        {{ t(`inbounds.tls.template.${template}`) }}
      </Button>
    </div>
    <Alert
      v-if="error"
      type="error"
    >
      {{ error }}
    </Alert>

    <template v-if="usesReality">
      <Input
        field-size="wide"
        :label="t('inbounds.tls.site')"
        :hint="t('inbounds.tls.siteHint')"
        :model-value="firstText(asDict(reality.handshake).server)"
        placeholder="www.microsoft.com"
        :disabled="disabled"
        @update:model-value="changeSite"
      />
      <div class="flex items-end gap-1">
        <Input
          field-size="wide"
          class="min-w-0 flex-1"
          :label="t('inbounds.tls.privateKey')"
          :model-value="privateKey"
          :disabled="disabled"
          @update:model-value="putReality({ private_key: $event })"
        />
        <Button
          type="button"
          variant="secondary"
          :disabled="disabled || busy"
          :title="t('inbounds.tls.newKey')"
          :aria-label="t('inbounds.tls.newKey')"
          @click="regenerateKey"
        >
          <ArrowPathIcon class="size-5" />
        </Button>
      </div>
      <div
        v-if="publicKey"
        class="min-w-0 text-sm"
      >
        <p class="text-xs text-text-secondary">{{ t('inbounds.tls.publicKey') }}</p>
        <p class="flex items-center gap-1">
          <code class="min-w-0 break-all">{{ publicKey }}</code>
          <CopyIcon :text="publicKey" />
        </p>
      </div>
      <div class="flex items-end gap-1">
        <Input
          field-size="wide"
          class="min-w-0 flex-1"
          :label="t('inbounds.tls.shortId')"
          :model-value="firstText(reality.short_id)"
          :disabled="disabled"
          @update:model-value="putReality({ short_id: $event ? [$event] : [] })"
        />
        <Button
          type="button"
          variant="secondary"
          :disabled="disabled || busy"
          :title="t('inbounds.tls.newShortId')"
          :aria-label="t('inbounds.tls.newShortId')"
          @click="putReality({ short_id: [generateShortId()] })"
        >
          <ArrowPathIcon class="size-5" />
        </Button>
      </div>
    </template>

    <template v-else-if="usesPEM">
      <div class="flex flex-wrap items-end gap-2">
        <Input
          field-size="wide"
          class="min-w-0 flex-1"
          :label="t('editor.serverName')"
          :model-value="firstText(tls.server_name)"
          placeholder="example.com"
          :disabled="disabled"
          @update:model-value="put({ server_name: $event })"
        />
        <Button
          type="button"
          variant="secondary"
          :disabled="disabled || !tls.server_name"
          :loading="busy"
          @click="regenerateCertificate"
        >
          {{ t('inbounds.tls.newCertificate') }}
        </Button>
      </div>
      <p class="text-xs text-text-secondary">{{ t('inbounds.tls.selfSignedNote') }}</p>
    </template>

    <template v-else-if="usesFiles">
      <Input
        field-size="wide"
        :label="t('inbounds.tls.certificatePath')"
        :model-value="firstText(tls.certificate_path)"
        placeholder="/etc/ssl/example.com/fullchain.pem"
        :disabled="disabled"
        @update:model-value="put({ certificate_path: $event })"
      />
      <Input
        field-size="wide"
        :label="t('inbounds.tls.keyPath')"
        :model-value="firstText(tls.key_path)"
        placeholder="/etc/ssl/example.com/privkey.pem"
        :disabled="disabled"
        @update:model-value="put({ key_path: $event })"
      />
    </template>

    <template v-else-if="acmeField">
      <Input
        field-size="wide"
        :label="t('inbounds.tls.domain')"
        :model-value="firstText(acme.domain)"
        placeholder="proxy.example.com"
        :disabled="disabled"
        @update:model-value="changeDomain"
      />
      <Input
        field-size="wide"
        :label="t('inbounds.tls.email')"
        :model-value="firstText(acme.email)"
        placeholder="admin@example.com"
        :disabled="disabled"
        @update:model-value="putACME({ email: $event })"
      />
      <p class="text-xs text-text-secondary">{{ t('inbounds.tls.acmeNote') }}</p>
    </template>

    <JsonField
      :key="applied"
      :model-value="value"
      :disabled="disabled"
      object-only
      :aria-label="t('editor.raw')"
      @update:model-value="emit('change', $event)"
    />
  </div>
</template>
