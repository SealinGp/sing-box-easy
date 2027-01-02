<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useInstance, roles, type Role } from './store'
import { useEndpointActions } from '../../shared/config/endpointActions'
import Input from '../../shared/ui/Input.vue'
import Button from '../../shared/ui/Button.vue'
import { useWorkspaceDirty } from '../../shared/ui/workspaceContext'
const device = useInstance()
const { t } = useI18n()
const editing = ref(false)
const name = ref('')
const chosen = ref<Role[]>([])
const saving = ref(false)
const error = ref('')
const actions = useEndpointActions()
function edit() {
  name.value = device.info?.profile.name ?? ''
  chosen.value = [...device.chosen]
  editing.value = true
  error.value = ''
}
useWorkspaceDirty(() => editing.value)
async function save() {
  saving.value = true
  try {
    await device.save({ name: name.value, roles: chosen.value })
    editing.value = false
  } catch (e) {
    error.value = String(e)
  } finally {
    saving.value = false
  }
}
</script>
<template>
  <div class="min-w-0 border-t border-border pt-3 text-sm">
    <div class="flex flex-wrap items-center gap-2">
      <strong class="wrap-anywhere">{{ device.name }}</strong>
      <span class="text-xs text-text-secondary">
        {{ device.info?.platform }} · {{ device.info?.host }}
      </span>
      <span
        v-if="device.info?.forwarding"
        class="text-xs text-text-secondary"
      >
        {{ t('machine.forwarding') }}
      </span>
      <Button
        v-if="actions?.admin.value && !editing"
        variant="secondary"
        size="sm"
        class="ml-auto"
        @click="edit"
      >
        {{ t('machine.edit') }}
      </Button>
    </div>
    <div
      v-if="editing"
      class="mt-2 grid max-w-xl gap-2"
    >
      <Input
        v-model="name"
        :label="t('machine.name')"
        :placeholder="device.info?.host"
        maxlength="64"
      />
      <div class="flex flex-wrap gap-2">
        <button
          v-for="r in roles"
          :key="r"
          type="button"
          class="rounded-lg border border-border px-3 py-2 text-xs aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
          :aria-pressed="chosen.includes(r)"
          @click="chosen = chosen.includes(r) ? chosen.filter((v) => v !== r) : [...chosen, r]"
        >
          {{ t('machine.' + r) }}
        </button>
      </div>
      <p class="text-xs text-text-secondary">{{ t('machine.autoHint') }}</p>
      <p
        v-if="error"
        role="alert"
        class="text-danger"
      >
        {{ error }}
      </p>
      <div class="flex gap-2">
        <Button
          size="sm"
          :loading="saving"
          @click="save"
        >
          {{ t('common.save') }}
        </Button>
        <Button
          size="sm"
          :disabled="saving"
          variant="secondary"
          @click="editing = false"
        >
          {{ t('common.cancel') }}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          @click="chosen = []"
        >
          {{ t('machine.auto') }}
        </Button>
      </div>
    </div>
    <p
      v-if="device.chosen.length"
      class="mt-2 text-xs"
    >
      {{ t('machine.manual') }} · {{ device.chosen.map((r) => t('machine.' + r)).join(' / ') }}
    </p>
    <p
      v-if="device.mismatch"
      class="mt-1 text-xs text-amber-600 dark:text-amber-400"
    >
      {{ t('machine.mismatch') }}
    </p>
    <details class="mt-2 text-xs">
      <summary class="cursor-pointer font-medium">
        {{ t('machine.evidence') }} ·
        {{ device.auto.map((r) => t('machine.' + r)).join(' / ') || t('machine.unknown') }}
      </summary>
      <ul class="mt-2 grid gap-1 text-text-secondary">
        <li
          v-for="ev in device.info?.evidence"
          :key="ev.role"
          class="wrap-anywhere"
        >
          {{ t('machine.' + ev.role) }} · {{ ev.from }} → {{ ev.via }}
        </li>
      </ul>
    </details>
  </div>
</template>
