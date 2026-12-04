<script setup lang="ts">
import { useWorkspaceActive, useWorkspaceDraft } from '../../shared/ui/workspaceContext'
import '../../style/masonry.css'
import { ref, onMounted, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { settingsService } from '../../features/settings/client'
import { useNotify } from '../../shared/ui/useNotify'
import CoreSettingsCard from '../../features/service/CoreSettingsCard.vue'
import LogSettingsCard from '../../features/logs/LogSettingsCard.vue'
import AboutCard from './AboutCard.vue'
import ProbeSettingsCard from '../../features/subscriptions/ProbeSettingsCard.vue'
import NodeQualitySettingsCard from '../../features/node-quality/NodeQualitySettingsCard.vue'

const notify = useNotify()
const { t } = useI18n()

const loading = ref(false)
const saving = ref(false)
const keep = ref(10)
const limits = ref({ min: 1, max: 100 })

const form = useWorkspaceDraft(
  () => keep.value,
  () => !loading.value,
)

const route = useRoute()
const active = useWorkspaceActive()
const settingsPage = useTemplateRef<HTMLElement>('settingsPage')

watch(
  [settingsPage, active, () => route.hash],
  ([page, visible, hash]) => {
    if (visible && ['#sing-box-core', '#sing-box-log', '#node-quality'].includes(hash)) {
      page?.querySelector(hash)?.scrollIntoView({ block: 'start' })
    }
  },
  { flush: 'post' },
)

onMounted(() => loadSettings())

const loadSettings = async () => {
  loading.value = true
  try {
    const { data } = await settingsService.getSettings()
    keep.value = data.config_versions_keep
  } catch (err) {
    notify.apiError(err, t('settings.toast.loadFailed'))
  } finally {
    loading.value = false
  }
}

const saveSettings = async () => {
  saving.value = true
  try {
    const resp = await settingsService.updateSettings({ config_versions_keep: keep.value })
    keep.value = resp.data.config_versions_keep
    limits.value = resp.data.limits
    form.accept(form.signature.value)
    notify.success(t('settings.toast.savedDetail'), t('settings.toast.savedTitle'))
  } catch (err) {
    notify.apiError(err, t('settings.toast.saveFailed'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div
    ref="settingsPage"
    class="page-shell masonry-container"
  >
    <div class="masonry-layout">
      <!-- Keep the core settings first in the vertical reading order. -->
      <CoreSettingsCard />
      <LogSettingsCard id="sing-box-log" />
      <!--
        About: what is running and on what, plus the language picker and the
        self-update controls. Deliberately one card — these are the things an
        operator checks together when reporting or diagnosing a problem.
      -->
      <AboutCard />

      <!-- Subscription node quality probing -->
      <ProbeSettingsCard />
      <NodeQualitySettingsCard />

      <!-- Config version retention -->
      <div class="bg-white dark:bg-gray-800 rounded-surface shadow p-4">
        <h3 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
          {{ $t('settings.versionHistory.title') }}
        </h3>
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">
          {{ $t('settings.versionHistory.desc', { min: limits.min, max: limits.max }) }}
        </p>

        <div
          v-if="loading"
          class="h-10 flex items-center"
        >
          <div class="animate-spin rounded-pill h-5 w-5 border-b-2 border-primary-600"></div>
        </div>
        <div
          v-else
          class="flex items-end gap-3"
        >
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('settings.versionHistory.versionsToKeep') }}
            </label>
            <input
              v-model.number="keep"
              type="number"
              :min="limits.min"
              :max="limits.max"
              class="w-32 rounded-control border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <button
            @click="saveSettings"
            :disabled="saving"
            class="px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors disabled:opacity-50"
          >
            <span v-if="saving">{{ $t('common.saving') }}</span>
            <span v-else>{{ $t('common.save') }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
