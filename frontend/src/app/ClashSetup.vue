<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { AdjustmentsHorizontalIcon } from '@heroicons/vue/24/outline'
import Input from '../shared/ui/Input.vue'
import Button from '../shared/ui/Button.vue'
import type { useClashSetup } from './useClashSetup'
import { localController } from './clashSetup'
const props = defineProps<{ setup: ReturnType<typeof useClashSetup> }>()
const {
  saved,
  draft,
  custom,
  configured,
  running,
  unknown,
  error,
  runtimeError,
  phase,
  busy,
  label,
  pending,
  invalid,
  refresh,
  enable,
} = props.setup
const { t } = useI18n()
const title = computed(() => {
  if (busy.value) return t('nav.clash.' + phase.value)
  if (!saved.value || unknown.value) return t('nav.clash.failed')
  if (!configured.value) return t('nav.clash.off')
  if (!running.value) return t('proxies.stopped')
  if (runtimeError.value.includes('clash_api.secret')) return t('nav.clash.auth')
  return t(pending.value ? 'nav.clash.pending' : 'nav.clash.unreachable')
})
</script>
<template>
  <section class="page-shell">
    <div
      class="mx-auto flex max-w-xl flex-col items-center gap-2 rounded-surface border border-border bg-bg-secondary p-3 md:my-4 md:gap-3 md:p-5 text-center text-sm text-text-secondary"
    >
      <AdjustmentsHorizontalIcon
        class="size-8 text-primary"
        aria-hidden="true"
      />
      <h2
        class="text-lg font-semibold text-text-primary"
        role="status"
      >
        {{ title }}
      </h2>
      <template v-if="saved && !unknown">
        <p v-if="!configured">{{ t('nav.clash.why') }}</p>
        <p
          v-if="!custom"
          class="break-all font-mono"
        >
          {{ saved.external_controller?.trim() || localController }}
        </p>
        <fieldset
          v-else
          :disabled="busy"
          class="grid w-full min-w-0 gap-3 text-left max-md:[&_input]:min-h-11"
        >
          <Input
            v-model="draft.address"
            :label="t('experimental.clash.externalController')"
            :error="invalid ? t('nav.clash.invalid') : undefined"
          />
          <Input
            v-model="draft.secret"
            type="password"
            autocomplete="new-password"
            :label="t('experimental.clash.secret')"
          />
          <label class="grid gap-1">
            {{ t('experimental.clash.defaultMode') }}
            <select
              v-model="draft.mode"
              class="min-h-11 md:min-h-9 rounded-control border border-border bg-bg-primary px-2"
            >
              <option
                v-for="mode in ['rule', 'global', 'direct']"
                :key="mode"
                :value="mode"
              >
                {{ t('experimental.clash.mode.' + mode) }}
              </option>
            </select>
          </label>
        </fieldset>
        <p
          v-if="running && !busy"
          class="text-xs"
        >
          {{ t('nav.clash.warning') }}
        </p>
      </template>
      <p
        v-if="error || runtimeError"
        role="alert"
        class="break-all text-danger"
      >
        {{ error || runtimeError }}
      </p>
      <div class="flex flex-wrap justify-center gap-2">
        <Button
          v-if="saved && !unknown && (!configured || !running || pending || custom)"
          :disabled="busy || invalid"
          @click="enable"
        >
          {{ t('nav.clash.' + label) }}
        </Button>
        <Button
          v-if="saved && !unknown"
          variant="secondary"
          :disabled="busy"
          :aria-expanded="custom"
          @click="custom = !custom"
        >
          {{ t(custom ? 'nav.clash.collapse' : 'nav.clash.custom') }}
        </Button>
        <Button
          v-if="!busy && (error || runtimeError || unknown || !saved)"
          variant="ghost"
          @click="refresh"
        >
          {{ t('proxies.retry') }}
        </Button>
      </div>
      <RouterLink
        v-if="!busy"
        to="/dashboard/experimental/clash-api"
        class="inline-flex min-h-11 items-center md:min-h-0 text-xs text-primary hover:underline focus-visible:outline-2"
      >
        {{ t('experimental.clash.title') }} →
      </RouterLink>
    </div>
  </section>
</template>
