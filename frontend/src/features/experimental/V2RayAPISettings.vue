<script setup lang="ts">
import ProxyLink from '../../shared/ui/ProxyLink.vue'
import { configSnapshot } from '../../shared/config/configSnapshot'
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import Reveal from '../../shared/ui/Reveal.vue'
import SaveFeedback from '../../shared/ui/SaveFeedback.vue'
import { useInlineSave } from '../../shared/ui/useInlineSave'
import { computed, watch, ref, onMounted } from 'vue'
import type { V2RayAPI } from '../../shared/config/document'
import Button from '../../shared/ui/Button.vue'
import Card from '../../shared/ui/Card.vue'
import Input from '../../shared/ui/Input.vue'
import { experimentalService } from './client'
import { useToast } from 'primevue'
import { useI18n } from 'vue-i18n'

const toast = useToast()
const { t } = useI18n()
const snapshot = configSnapshot(() => t('nav.stalePage'))

// Local state
const loading = ref(false)
const loadError = ref('')
const settings = ref<V2RayAPI>({
  listen: '',
  stats: {
    enabled: false,
    inbounds: [],
    outbounds: [],
    users: [],
  },
})

const inboundsText = ref('')
const outboundsText = ref('')
const outboundTags = computed(() => [
  ...new Set(
    outboundsText.value
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  ),
])
const usersText = ref('')

const { saving, saveError, savedMessage, clearSaveFeedback, persist } = useInlineSave(
  () => [settings.value, inboundsText.value, outboundsText.value, usersText.value],
  () => !loading.value && !loadError.value,
)

// Fetch V2Ray API config
const fetchV2RayAPI = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await experimentalService.getV2RayAPI()
    snapshot.remember(data)
    if (data) {
      settings.value = { ...data }

      // Initialize stats if not exists
      if (!settings.value.stats) {
        settings.value.stats = {
          enabled: false,
          inbounds: [],
          outbounds: [],
          users: [],
        }
      }

      // Convert arrays to comma-separated strings for display
      if (data.stats) {
        inboundsText.value = data.stats.inbounds?.join(', ') || ''
        outboundsText.value = data.stats.outbounds?.join(', ') || ''
        usersText.value = data.stats.users?.join(', ') || ''
      }
    }
  } catch (err: any) {
    loadError.value = err.message || t('experimental.v2ray.toast.fetchFailed')
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('experimental.v2ray.toast.fetchFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

// Update V2Ray API config
const handleSave = async () => {
  if (saving.value || loading.value || loadError.value) return
  const config: V2RayAPI = {
    listen: settings.value.listen,
    stats: {
      enabled: settings.value.stats?.enabled || false,
      inbounds: [],
      outbounds: [],
      users: [],
    },
  }

  // Convert text inputs to arrays
  if (config.stats) {
    if (inboundsText.value) {
      config.stats.inbounds = inboundsText.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    }

    if (outboundsText.value) {
      config.stats.outbounds = outboundTags.value
    }

    if (usersText.value) {
      config.stats.users = usersText.value
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    }
  }

  await persist(
    async () => {
      snapshot.assertCurrent((await experimentalService.getV2RayAPI()).data)
      await experimentalService.updateV2RayAPI(config)
      snapshot.remember((await experimentalService.getV2RayAPI()).data)
    },
    t('experimental.v2ray.toast.updatedOk'),
    t('experimental.v2ray.toast.updateFailed'),
  )
}

watch([settings, inboundsText, outboundsText, usersText], clearSaveFeedback, { deep: true })

// Load data on mount
onMounted(() => {
  fetchV2RayAPI()
})
</script>

<template>
  <div>
    <Card>
      <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">
        {{ $t('experimental.v2ray.title') }}
      </h3>

      <div
        v-if="loading"
        class="flex items-center justify-center py-12"
      >
        <div class="animate-spin rounded-pill h-8 w-8 border-b-2 border-primary-600"></div>
      </div>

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
          @click="fetchV2RayAPI"
        >
          {{ $t('common.refresh') }}
        </Button>
      </div>

      <fieldset
        v-else
        :disabled="saving"
        @input="clearSaveFeedback"
        @change="clearSaveFeedback"
        class="min-w-0 space-y-4"
      >
        <!-- API Listen Address -->
        <div>
          <div class="flex items-center gap-1">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              {{ $t('experimental.v2ray.listen') }}
            </label>
            <FieldHelp
              :label="$t('experimental.v2ray.listen')"
              :text="$t('experimental.v2ray.listenHelp')"
            />
          </div>
          <Input
            :aria-label="$t('experimental.v2ray.listen')"
            v-model="settings.listen"
            placeholder="127.0.0.1:8080"
          />
        </div>

        <!-- Stats Service -->
        <div class="border-t border-gray-200 dark:border-gray-700 pt-4">
          <h4 class="text-sm font-medium text-gray-900 dark:text-gray-100 mb-4">
            {{ $t('experimental.v2ray.stats.title') }}
          </h4>

          <div class="space-y-4">
            <!-- Enable Stats -->
            <div class="flex items-start">
              <div class="flex items-center h-5">
                <input
                  type="checkbox"
                  id="stats_enabled"
                  v-model="settings.stats!.enabled"
                  class="w-4 h-4 text-primary-600 bg-gray-100 border-gray-300 rounded focus:ring-primary-500 dark:focus:ring-primary-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
                />
              </div>
              <div class="ml-3">
                <div class="flex items-center gap-1">
                  <label
                    for="stats_enabled"
                    class="text-sm font-medium text-gray-700 dark:text-gray-300"
                  >
                    {{ $t('experimental.v2ray.stats.enable') }}
                  </label>
                  <FieldHelp
                    :label="$t('experimental.v2ray.stats.enable')"
                    :text="$t('experimental.v2ray.stats.enableHelp')"
                  />
                </div>
              </div>
            </div>

            <Reveal :open="!!settings.stats?.enabled">
              <div class="space-y-4">
                <!-- Monitored Inbounds -->
                <div>
                  <div class="flex items-center gap-1">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {{ $t('experimental.v2ray.stats.inbounds') }}
                    </label>
                    <FieldHelp
                      :label="$t('experimental.v2ray.stats.inbounds')"
                      :text="$t('experimental.v2ray.stats.inboundsHelp')"
                    />
                  </div>
                  <Input
                    :aria-label="$t('experimental.v2ray.stats.inbounds')"
                    v-model="inboundsText"
                    :placeholder="$t('experimental.v2ray.stats.inboundsPlaceholder')"
                    :disabled="!settings.stats?.enabled"
                  />
                </div>

                <!-- Monitored Outbounds -->
                <div>
                  <div class="flex items-center gap-1">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {{ $t('experimental.v2ray.stats.outbounds') }}
                    </label>
                    <FieldHelp
                      :label="$t('experimental.v2ray.stats.outbounds')"
                      :text="$t('experimental.v2ray.stats.outboundsHelp')"
                    />
                  </div>
                  <Input
                    :aria-label="$t('experimental.v2ray.stats.outbounds')"
                    v-model="outboundsText"
                    :placeholder="$t('experimental.v2ray.stats.outboundsPlaceholder')"
                    :disabled="!settings.stats?.enabled"
                  />
                  <div
                    v-if="settings.stats?.enabled && outboundTags.length"
                    class="mt-1 flex flex-wrap gap-x-3 text-xs"
                  >
                    <ProxyLink
                      v-for="tag in outboundTags"
                      :key="tag"
                      :tag="tag"
                    />
                  </div>
                </div>

                <!-- Monitored Users -->
                <div>
                  <div class="flex items-center gap-1">
                    <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      {{ $t('experimental.v2ray.stats.users') }}
                    </label>
                    <FieldHelp
                      :label="$t('experimental.v2ray.stats.users')"
                      :text="$t('experimental.v2ray.stats.usersHelp')"
                    />
                  </div>
                  <Input
                    :aria-label="$t('experimental.v2ray.stats.users')"
                    v-model="usersText"
                    :placeholder="$t('experimental.v2ray.stats.usersPlaceholder')"
                    :disabled="!settings.stats?.enabled"
                  />
                </div>
              </div>
            </Reveal>
          </div>
        </div>

        <!-- Info Box -->
        <div
          class="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-surface p-4"
        >
          <p class="text-sm text-blue-700 dark:text-blue-300">
            <strong>{{ $t('experimental.v2ray.note') }}</strong>
            {{ $t('experimental.v2ray.noteText') }}
          </p>
        </div>

        <!-- Save Button -->
        <div
          class="flex items-center justify-end gap-3 pt-4 border-t border-gray-200 dark:border-gray-700"
        >
          <SaveFeedback
            :error="saveError"
            :message="savedMessage"
          />
          <!-- `action` drops the drop shadow: the footer sits inside the panel,
               so a raised pill reads as floating above it. -->
          <Button
            @click="handleSave"
            variant="primary"
            action
            :loading="saving"
          >
            {{ $t('experimental.v2ray.save') }}
          </Button>
        </div>
      </fieldset>
    </Card>
  </div>
</template>
