<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { endpoints, type Endpoint } from './client'
import { problem, payload, readJson, supported } from './form'
import WireGuardFields from './WireGuardFields.vue'
import TailscaleFields from './TailscaleFields.vue'
import Input from '../../shared/ui/Input.vue'
import Button from '../../shared/ui/Button.vue'
import Dialog from '../../shared/ui/volt/Dialog.vue'
import { activation } from '../../shared/config/activation'
import { coreProfile } from '../../shared/config/coreProfile'
import { useConfigCatalog } from '../../shared/config/catalog'
import { useWorkspaceDirty } from '../../shared/ui/workspaceContext'

const props = defineProps<{ item?: Endpoint; suggestion?: string }>()
const emit = defineEmits<{ close: []; saved: [tag: string] }>()
const catalog = useConfigCatalog()
const { t } = useI18n()
const error = ref('')
const busy = ref(false)
const drafts: Record<string, Endpoint> = Object.create(null)
const draft = ref<Endpoint>(
  props.item
    ? structuredCloneSafe(props.item)
    : { type: 'wireguard', tag: props.suggestion ?? '', peers: [{}] },
)
function structuredCloneSafe(item: Endpoint) {
  return JSON.parse(JSON.stringify(item)) as Endpoint
}
const version = computed(
  () => coreProfile.info.value?.installed?.version ?? coreProfile.info.value?.version,
)
const raw = ref<string | null>(null)
const original = JSON.stringify(draft.value)
useWorkspaceDirty(() => raw.value !== null || JSON.stringify(draft.value) !== original)
function switchType(type: string) {
  if (draft.value.type === type) return
  drafts[draft.value.type] = draft.value
  draft.value = drafts[type] ?? {
    type,
    tag: draft.value.tag,
    ...(type === 'wireguard' ? { peers: [{}] } : {}),
  }
  error.value = ''
}
function fromJson() {
  if (raw.value === null) return true
  try {
    draft.value = readJson(raw.value)
    raw.value = null
    error.value = ''
    return true
  } catch {
    error.value = t('ep.invalid')
    return false
  }
}
function toggle() {
  if (raw.value !== null) {
    fromJson()
    return
  }
  raw.value = JSON.stringify(payload(draft.value), null, 2)
  error.value = ''
}
async function save() {
  if (busy.value) return
  const technical = raw.value !== null
  if (!fromJson()) return
  const data = technical ? draft.value : payload(draft.value)
  const issue = problem(data)
  if (issue) {
    error.value = t('ep.' + issue)
    return
  }
  if (!supported(data.type, version.value)) {
    error.value = t('ep.version')
    return
  }
  busy.value = true
  try {
    await endpoints.save(data, props.item?.tag)
    activation.schedule()
    await catalog.fetchOutbounds().catch(() => undefined)
    emit('saved', data.tag)
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Dialog
    visible
    modal
    class="w-[min(40rem,95vw)]"
    :closable="!busy"
    :close-on-escape="!busy"
    :header="item ? t('ep.edit') : t('ep.create')"
    @update:visible="!busy && emit('close')"
  >
    <div class="grid min-w-0 gap-3 text-sm">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          v-if="!item && raw === null"
          class="flex gap-1"
        >
          <Button
            v-for="kind in ['wireguard', 'tailscale']"
            :key="kind"
            size="sm"
            :variant="draft.type === kind ? 'primary' : 'secondary'"
            :aria-pressed="draft.type === kind"
            :disabled="!supported(kind, version)"
            @click="switchType(kind)"
          >
            {{ kind === 'wireguard' ? 'WireGuard' : 'Tailscale' }}
          </Button>
        </div>
        <span
          v-else
          class="font-medium"
        >
          {{ draft.type }}
        </span>
        <Button
          variant="ghost"
          size="sm"
          @click="toggle"
        >
          {{ raw === null ? t('ep.json') : t('ep.form') }}
        </Button>
      </div>
      <template v-if="raw !== null">
        <p class="text-xs text-text-secondary">{{ t('ep.sensitive') }}</p>
        <textarea
          v-model="raw"
          class="h-[48dvh] w-full rounded-lg border border-border bg-bg-secondary p-3 font-mono text-xs focus:outline-primary"
          spellcheck="false"
          aria-label="JSON"
        />
      </template>
      <template v-else>
        <Input
          v-model="draft.tag"
          :label="t('ep.tag')"
          required
        />
        <WireGuardFields
          v-if="draft.type === 'wireguard'"
          v-model="draft"
        />
        <TailscaleFields
          v-else-if="draft.type === 'tailscale'"
          v-model="draft"
        />
        <p v-else>{{ t('ep.other') }}</p>
        <Input
          v-model="draft.detour"
          :label="t('ep.detour')"
          :placeholder="t('ep.optional')"
        />
      </template>
    </div>
    <template #footer>
      <div class="w-full">
        <p
          v-if="error"
          role="alert"
          class="mb-2 wrap-anywhere text-left text-sm text-danger"
        >
          {{ error }}
        </p>
        <div class="flex justify-end gap-2">
          <Button
            variant="secondary"
            :disabled="busy"
            @click="emit('close')"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button
            :loading="busy"
            @click="save"
          >
            {{ t('common.save') }}
          </Button>
        </div>
      </div>
    </template>
  </Dialog>
</template>
