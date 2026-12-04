<script setup lang="ts">
import { ref, onMounted, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { logService } from './client'
import { type LogConfig } from '../../shared/config/document'
import { useInlineSave } from '../../shared/ui/useInlineSave'
import { Select } from '../../shared/ui/volt'
import Card from '../../shared/ui/Card.vue'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import Reveal from '../../shared/ui/Reveal.vue'
import SaveFeedback from '../../shared/ui/SaveFeedback.vue'

const levelId = useId()
const { t } = useI18n()
const defaults = (): LogConfig => ({ disabled: false, level: 'info', output: '', timestamp: true })
const logConfig = ref<LogConfig>(defaults())
const loading = ref(false)
const loadError = ref('')
const { saving, saveError, savedMessage, persist, clearSaveFeedback } = useInlineSave(
  () => logConfig.value,
  () => !loading.value && !loadError.value,
)

const logLevelOptions = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'panic'].map(
  (level) => ({ value: level, label: level.toUpperCase() }),
)
watch(logConfig, clearSaveFeedback, { deep: true })

async function loadLog() {
  loading.value = true
  loadError.value = ''
  try {
    const response = await logService.getLog()
    logConfig.value = response.data || defaults()
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : t('log.toast.loadFailed')
  } finally {
    loading.value = false
  }
}
async function saveLog() {
  if (loading.value || loadError.value) return
  await persist(
    () => logService.updateLog({ ...logConfig.value }),
    t('log.toast.savedOk'),
    t('log.toast.saveFailed'),
  )
}
onMounted(loadLog)
</script>

<template>
  <Card :title="$t('log.cardTitle')">
    <p
      v-if="loading"
      role="status"
      class="py-8 text-center text-text-secondary"
    >
      {{ $t('log.loading') }}
    </p>
    <div
      v-else-if="loadError"
      class="space-y-3"
    >
      <p
        role="alert"
        class="text-sm text-danger"
      >
        {{ loadError }}
      </p>
      <Button
        variant="secondary"
        @click="loadLog"
      >
        {{ $t('common.refresh') }}
      </Button>
    </div>
    <fieldset
      v-else
      :disabled="saving"
      class="min-w-0 space-y-4"
    >
      <div class="flex items-center gap-2">
        <label class="flex items-center gap-2 text-sm font-medium">
          <input
            v-model="logConfig.disabled"
            type="checkbox"
            class="h-4 w-4 accent-primary"
          />
          {{ $t('log.disabled.label') }}
        </label>
        <FieldHelp
          :label="$t('log.disabled.label')"
          :text="$t('log.disabled.help')"
        />
      </div>
      <Reveal :open="!logConfig.disabled">
        <div class="space-y-4 pt-1">
          <div>
            <div class="mb-1 flex items-center gap-1">
              <label
                :for="levelId"
                class="text-sm font-medium"
              >
                {{ $t('log.level.label') }}
              </label>
              <FieldHelp
                :label="$t('log.level.label')"
                :text="$t('log.level.help')"
              />
            </div>
            <Select
              :input-id="levelId"
              :placeholder="$t('log.coreDefault')"
              :aria-label="$t('log.level.label')"
              :disabled="saving"
              class="w-full"
              v-model="logConfig.level"
              :options="logLevelOptions"
              optionLabel="label"
              optionValue="value"
            />
          </div>
          <Input
            v-model="logConfig.output"
            :label="$t('log.output.label')"
            :hint="$t('log.output.help')"
            :placeholder="$t('log.output.placeholder')"
          />
          <div class="flex items-center gap-2">
            <label class="flex items-center gap-2 text-sm font-medium">
              <input
                v-model="logConfig.timestamp"
                type="checkbox"
                class="h-4 w-4 accent-primary"
              />
              {{ $t('log.timestamp.label') }}
            </label>
            <FieldHelp
              :label="$t('log.timestamp.label')"
              :text="$t('log.timestamp.help')"
            />
          </div>
        </div>
      </Reveal>
      <details class="text-sm">
        <summary class="cursor-pointer text-text-secondary">{{ $t('log.preview') }}</summary>
        <pre
          class="mt-2 overflow-x-auto rounded-control bg-bg-primary p-3"
        ><code>{{ JSON.stringify({ log: logConfig }, null, 2) }}</code></pre>
      </details>
      <div class="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button
          variant="secondary"
          @click="logConfig = defaults()"
        >
          {{ $t('log.resetDefaults') }}
        </Button>
        <SaveFeedback
          :error="saveError"
          :message="savedMessage"
        />
        <Button
          :loading="saving"
          @click="saveLog"
        >
          {{ $t('log.saveConfig') }}
        </Button>
      </div>
    </fieldset>
  </Card>
</template>
