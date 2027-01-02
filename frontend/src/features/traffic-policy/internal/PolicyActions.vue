<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '../../../shared/ui/Button.vue'
import { useConfirm } from '../../../shared/ui/useConfirm'
const props = defineProps<{
  busy: boolean
  error: string
  reason: string
  sections: string[]
  conflicts: string[]
  dirty: boolean
}>()
const emit = defineEmits<{ refresh: [keep?: boolean]; cancel: [] }>()
const { t } = useI18n()
const { confirm } = useConfirm()
async function cancel() {
  if (
    !props.dirty ||
    (await confirm({
      message: t('managed.ux.discard'),
      confirmLabel: t('managed.ux.discardButton'),
      tone: 'danger',
    }))
  )
    emit('cancel')
}
function label(key: string) {
  return t(
    key === 'outbound'
      ? 'lab.outbound'
      : key === 'conditions'
        ? 'managed.ux.route'
        : 'managed.' + key,
  )
}
</script>
<template>
  <footer
    class="sticky bottom-[var(--dock-clearance,0px)] z-10 -mx-2 space-y-2 rounded-control border-t border-border bg-bg-secondary px-2 pt-2 pb-[max(.5rem,env(safe-area-inset-bottom))]"
  >
    <div
      v-if="error"
      role="alert"
      class="max-h-[24dvh] overflow-auto text-sm break-words text-danger"
    >
      <p>{{ error }}</p>
      <p
        v-if="sections.length"
        class="text-text-primary"
      >
        {{ t('managed.ux.sections') }} ·
        {{ sections.map((key) => t('managed.ux.' + key)).join(' · ') }}
      </p>
      <p v-if="conflicts.length">{{ conflicts.map(label).join(' · ') }}</p>
      <RouterLink
        v-if="reason === 'unsupported_core'"
        class="underline"
        to="/dashboard/config/compatibility"
      >
        {{ t('managed.ux.review') }}
      </RouterLink>
    </div>
    <div class="flex flex-wrap justify-end gap-2">
      <Button
        variant="ghost"
        :disabled="busy"
        @click="cancel"
      >
        {{ t('lab.cancel') }}
      </Button>
      <template v-if="conflicts.length">
        <Button
          variant="secondary"
          :disabled="busy"
          @click="emit('refresh', true)"
        >
          {{ t('managed.ux.mine') }}
        </Button>
        <Button
          :disabled="busy"
          @click="emit('refresh', false)"
        >
          {{ t('managed.ux.latest') }}
        </Button>
      </template>
      <Button
        v-else-if="sections.length || (reason && reason !== 'unsupported_core')"
        :loading="busy"
        @click="emit('refresh')"
      >
        {{ t(sections.length ? 'managed.ux.load' : 'managed.ux.review') }}
      </Button>
      <Button
        v-else
        type="submit"
        :loading="busy"
      >
        {{ t('managed.preview') }}
      </Button>
    </div>
  </footer>
</template>
