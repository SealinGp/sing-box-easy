<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BoltIcon, CheckCircleIcon } from '@heroicons/vue/24/outline'
import Button from '../../../shared/ui/Button.vue'
import { ContextPanel } from '../../../shared/ui/volt'
import { createQuickInbound } from './inboundShare'
const { t, te } = useI18n()
const emit = defineEmits<{ created: []; share: [tag: string] }>()
const protocols = [
  ['shadowsocks', 'Shadowsocks'],
  ['vmess', 'VMess'],
  ['socks', 'SOCKS5'],
  ['http', 'HTTP'],
]
const visible = ref(false),
  kind = ref('shadowsocks'),
  busy = ref(false),
  error = ref('')
const result = ref<Awaited<ReturnType<typeof createQuickInbound>>>()
function open() {
  kind.value = 'shadowsocks'
  error.value = ''
  result.value = undefined
  visible.value = true
}
async function save() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    result.value = await createQuickInbound(kind.value)
    emit('created')
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    error.value = te(msg) ? t(msg) : msg || t('common.error')
  } finally {
    busy.value = false
  }
}
function share() {
  if (!result.value) return
  visible.value = false
  emit('share', result.value.tag)
}
</script>
<template>
  <Button
    variant="secondary"
    @click="open"
  >
    <BoltIcon class="size-4" />
    {{ t('nodeShare.quick') }}
  </Button>
  <ContextPanel
    v-model:visible="visible"
    modal
    :closable="!busy"
    :dismissable="!busy"
    :close-on-escape="!busy"
    :header="t('nodeShare.quick')"
    class="w-[calc(100vw-2rem)] max-w-md"
  >
    <div
      v-if="result"
      class="flex items-center gap-3"
    >
      <CheckCircleIcon class="size-7 text-success" />
      <div>
        <p class="font-semibold">{{ result.tag }}</p>
        <p class="text-sm text-text-secondary">
          {{ t('nodeShare.created', { port: result.listen_port }) }}
        </p>
      </div>
    </div>
    <fieldset
      v-else
      :disabled="busy"
      class="space-y-3"
    >
      <legend class="mb-2 text-sm font-semibold">{{ t('nodeShare.protocol') }}</legend>
      <div class="grid grid-cols-2 gap-2">
        <label
          v-for="[value, label] in protocols"
          :key="value"
          class="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm"
          :class="
            kind === value
              ? 'border-primary-500 bg-primary-50 text-primary-800 dark:bg-primary-950 dark:text-primary-200'
              : 'border-border text-text-primary'
          "
        >
          <input
            v-model="kind"
            type="radio"
            name="quick-protocol"
            :value="value"
            class="accent-primary-600"
          />
          {{ label }}
        </label>
      </div>
      <p class="text-sm text-text-secondary">{{ t('nodeShare.auto') }}</p>
      <p
        v-if="kind === 'socks' || kind === 'http'"
        class="text-sm text-warning"
      >
        {{ t('nodeShare.plain') }}
      </p>
    </fieldset>
    <p
      v-if="error"
      role="alert"
      class="mt-3 text-sm text-danger"
    >
      {{ error }}
    </p>
    <template #footer>
      <Button
        variant="secondary"
        :disabled="busy"
        @click="visible = false"
      >
        {{ t('common.close') }}
      </Button>
      <Button
        v-if="result"
        variant="primary"
        @click="share"
      >
        {{ t('nodeShare.title') }}
      </Button>
      <Button
        v-else
        variant="primary"
        :loading="busy"
        @click="save"
      >
        {{ t('nodeShare.create') }}
      </Button>
    </template>
  </ContextPanel>
</template>
