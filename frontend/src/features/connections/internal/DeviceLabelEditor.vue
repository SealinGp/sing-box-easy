<script setup lang="ts">
import { ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { Popover } from '../../../volt'
import { useWorkspaceDirty } from '../../../shared/ui/workspaceContext'
import Button from '../../../components/Button.vue'
import { useDeviceLabelsStore } from '../../../stores/deviceLabels'
import { apiErrorMessage } from '../../../utils/apiErrorMessage'

const { t } = useI18n()
const store = useDeviceLabelsStore()
const panel = ref<InstanceType<typeof Popover>>()
const inputId = useId()
const visible = ref(false)
const original = ref('')
const ip = ref('')
const draft = ref('')
const error = ref('')
const busy = ref(false)
let generation = 0
useWorkspaceDirty(() => visible.value && draft.value !== original.value)
function show(address: string, name: string, target: HTMLElement) {
  if (busy.value) return
  generation++
  visible.value = true
  original.value = name
  ip.value = address
  draft.value = name
  error.value = ''
  busy.value = false
  panel.value?.showAt(target)
}
async function save() {
  if (busy.value) return
  const current = generation
  busy.value = true
  error.value = ''
  try {
    await store.save(ip.value, draft.value.trim())
    if (current === generation) panel.value?.hide()
  } catch (err) {
    if (current === generation)
      error.value = apiErrorMessage(err, t('connections.deviceName.failed'))
  } finally {
    if (current === generation) busy.value = false
  }
}
defineExpose({ show })
</script>

<template>
  <Popover
    ref="panel"
    :aria-label="t('connections.deviceName.edit')"
    :dismissable="!busy"
    :close-on-escape="!busy"
    @hide="
      () => {
        generation++
        visible = false
      }
    "
  >
    <form
      class="device-label-form flex w-[min(280px,calc(100vw-70px))] flex-col gap-2.5"
      @submit.prevent="save"
    >
      <label
        class="text-sm font-medium"
        :for="inputId"
      >
        {{ t('connections.deviceName.edit') }}
      </label>
      <span class="text-xs text-text-secondary">{{ ip }}</span>
      <input
        :id="inputId"
        v-model="draft"
        maxlength="64"
        :placeholder="t('connections.settings.labelPlaceholder')"
        class="rounded-control border border-border bg-bg-secondary px-3 py-2 text-sm"
        :disabled="busy"
      />
      <span class="text-xs text-text-secondary">{{ t('connections.deviceName.shared') }}</span>
      <p
        v-if="error"
        role="alert"
        class="text-xs text-red-600"
      >
        {{ error }}
      </p>
      <div class="flex justify-end gap-2">
        <Button
          variant="secondary"
          :disabled="busy"
          @click="panel?.hide()"
        >
          {{ t('connections.deviceName.cancel') }}
        </Button>
        <Button
          type="submit"
          :disabled="busy"
        >
          {{ t(busy ? 'connections.deviceName.saving' : 'connections.deviceName.save') }}
        </Button>
      </div>
    </form>
  </Popover>
</template>
