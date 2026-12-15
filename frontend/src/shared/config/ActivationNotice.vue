<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirm } from '../ui/useConfirm'
import Button from '../ui/Button.vue'
import Dialog from '../ui/volt/Dialog.vue'
import RevisionSummary from './downloads/RevisionSummary.vue'
import { activation, restartKey } from './activation'
defineProps<{ global?: boolean; message?: string }>()
const { t } = useI18n()
const { confirm } = useConfirm()
const { current, checking, busy, issue, refresh } = activation
const restart = inject(restartKey, null)
const open = ref(false)
const later = ref('')
const state = computed(() => current.value?.state ?? 'unknown')
function recheck() {
  issue.value = ''
  void refresh(true)
}
async function requestRestart() {
  if (!restart || busy.value) return
  const saved = current.value?.saved
  const accepted = await confirm({
    title: t('managed.ux.restart'),
    message: t('managed.ux.restartWarning'),
    confirmLabel: t('managed.ux.restart'),
    cancelLabel: t('managed.ux.later'),
  })
  if (!accepted) return
  if (current.value?.saved !== saved) {
    issue.value = 'changed'
    return
  }
  await activation.restart(restart)
}
</script>
<template>
  <button
    v-if="global && (state === 'pending' || busy || issue)"
    type="button"
    class="shrink-0 px-2 text-xs font-medium text-warning hover:underline focus-visible:ring-2 focus-visible:ring-primary"
    @click="open = true"
  >
    {{ t('managed.ux.' + (busy ? 'restarting' : issue ? 'check' : 'pending')) }}
  </button>
  <component
    :is="global ? Dialog : 'aside'"
    v-if="!global || open"
    v-bind="global ? { visible: open, header: t('lifecycle.current'), modal: true } : {}"
    :class="global ? 'w-full max-w-lg' : 'rounded-control border border-border p-3'"
    @update:visible="open = $event"
  >
    <div
      class="space-y-2 text-sm"
      role="status"
    >
      <p
        v-if="message"
        class="font-medium text-success"
      >
        {{ message }}
      </p>
      <p
        v-if="checking && !busy"
        class="text-text-secondary"
      >
        {{ t('common.loading') }}
      </p>
      <RevisionSummary
        v-else-if="global && current"
        :value="current"
      />
      <p
        v-else
        class="text-text-secondary"
      >
        {{ t('lifecycle.current') }} · {{ t('lifecycle.states.' + state) }}
      </p>
      <p
        v-if="issue"
        role="alert"
        class="text-danger"
      >
        {{ t('managed.ux.' + issue) }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <template
          v-if="
            ((state === 'pending' && !checking) || busy) &&
            restart &&
            (global || later !== current?.saved)
          "
        >
          <Button
            variant="secondary"
            size="sm"
            :disabled="busy"
            @click="global ? (open = false) : (later = current?.saved || '')"
          >
            {{ t('managed.ux.later') }}
          </Button>
          <Button
            size="sm"
            :loading="busy"
            :disabled="checking"
            @click="requestRestart"
          >
            {{ t('managed.ux.restart') }}
          </Button>
        </template>
        <RouterLink
          v-if="state === 'stopped' || state === 'unknown' || issue"
          class="text-primary underline"
          to="/dashboard/overview"
          @click="open = false"
        >
          {{ t('managed.ux.service') }}
        </RouterLink>
        <Button
          v-if="state === 'unknown' || global || issue"
          size="sm"
          variant="ghost"
          :loading="checking"
          :disabled="busy"
          @click="recheck"
        >
          {{ t('managed.ux.check') }}
        </Button>
      </div>
    </div>
  </component>
</template>
