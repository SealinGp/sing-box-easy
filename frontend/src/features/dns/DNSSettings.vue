<script setup lang="ts">
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import Reveal from '../../shared/ui/Reveal.vue'
import SaveFeedback from '../../shared/ui/SaveFeedback.vue'
import { useInlineSave } from '../../shared/ui/useInlineSave'
import { ref, watch, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DNSOptions as DNS } from '../../shared/config/dns'
import Button from '../../shared/ui/Button.vue'
import Card from '../../shared/ui/Card.vue'
import { Select } from '../../shared/ui/volt'
import { FILTER_THRESHOLD } from '../../shared/ui/selectFilter'
import { dnsService } from './client'
import { useToast } from 'primevue'
import { useDNSStore } from './store'
import { storeToRefs } from 'pinia'
import { dnsServerOptionLabel } from '../../shared/config/dnsServerLabel'

import DNSCacheAction from './internal/DNSCacheAction.vue'
const props = defineProps<{ canManage: () => Promise<boolean> }>()
const admin = ref(false)
const toast = useToast()
const { t } = useI18n()
const dnsStore = useDNSStore()
const { dnsServers } = storeToRefs(dnsStore)

// Local state
const loading = ref(false)
const loadError = ref('')
const dnsConfig = ref<DNS | null>(null)

const strategyOptions = computed(() => [
  { value: 'prefer_ipv4', label: t('dns.settings.strategyOptions.preferIpv4') },
  { value: 'prefer_ipv6', label: t('dns.settings.strategyOptions.preferIpv6') },
  { value: 'ipv4_only', label: t('dns.settings.strategyOptions.ipv4Only') },
  { value: 'ipv6_only', label: t('dns.settings.strategyOptions.ipv6Only') },
])

const serverOptions = computed(() => {
  const options = [{ value: '', label: t('dns.settings.finalServerSelect') }]
  if (dnsServers.value) {
    dnsServers.value.forEach((server) => {
      options.push({ value: server.tag, label: dnsServerOptionLabel(server) })
    })
  }
  return options
})

const settings = ref({
  strategy: 'prefer_ipv4',
  disable_cache: false,
  disable_expire: false,
  final: '',
})

const { saving, saveError, savedMessage, clearSaveFeedback, persist } = useInlineSave(
  () => settings.value,
  () => !loading.value && !loadError.value,
)

// Fetch DNS config
const fetchDNSConfig = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await dnsService.getDNS()
    dnsConfig.value = data
  } catch (err: any) {
    loadError.value = err.message || t('dns.settings.toast.fetchFailed')
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('dns.settings.toast.fetchFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

// Watch for config changes. `immediate: true` is unnecessary because the
// initial value is always null (fetched after mount), so the guarded body
// would not run.
watch(
  () => dnsConfig.value,
  (newConfig) => {
    if (newConfig) {
      settings.value = {
        strategy: newConfig.strategy || 'prefer_ipv4',
        disable_cache: newConfig.disable_cache || false,
        disable_expire: newConfig.disable_expire || false,
        final: newConfig.final || '',
      }
    }
  },
  { flush: 'sync' },
)

const handleSave = async () => {
  if (saving.value || loading.value || loadError.value) return
  const draft = { ...settings.value }
  await persist(
    async () => {
      // Other workspace pages may have changed servers or rules since this form opened.
      const latest = await dnsService.getDNS()
      await dnsService.updateDNS({
        ...latest.data,
        ...draft,
        disable_expire: !draft.disable_cache && draft.disable_expire,
      } as DNS)
    },
    t('dns.settings.toast.updatedOk'),
    t('dns.settings.toast.updateFailed'),
  )
}

watch([settings], clearSaveFeedback, { deep: true })

// Load data on mount
onMounted(() => {
  props
    .canManage()
    .then((value) => (admin.value = value))
    .catch(() => {})
  fetchDNSConfig()
  dnsStore.fetchDNSServers() // Fetch shared DNS servers
})
</script>

<template>
  <div>
    <!-- The heading comes from Card's own `title` prop rather than a local <h3>:
         one spelling of the card title, and it carries the compact `mb-3`. -->
    <Card :title="$t('dns.settings.heading')">
      <div
        v-if="loading"
        class="flex items-center justify-center py-8"
      >
        <div class="animate-spin rounded-pill h-6 w-6 border-b-2 border-primary-600"></div>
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
          @click="fetchDNSConfig"
        >
          {{ $t('common.refresh') }}
        </Button>
      </div>

      <fieldset
        v-else
        :disabled="saving"
        @input="clearSaveFeedback"
        @change="clearSaveFeedback"
        class="min-w-0 space-y-3"
      >
        <!-- Domain Strategy -->
        <div>
          <div class="flex items-center gap-1">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('dns.settings.strategy') }}
            </label>
            <FieldHelp
              :label="$t('dns.settings.strategy')"
              :text="$t('dns.settings.strategyHelp')"
            />
          </div>
          <Select
            :disabled="saving"
            class="w-full"
            optionLabel="label"
            optionValue="value"
            v-model="settings.strategy"
            :options="strategyOptions"
          />
        </div>

        <!-- Final DNS Server -->
        <div>
          <div class="flex items-center gap-1">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {{ $t('dns.settings.finalServer') }}
            </label>
            <FieldHelp
              :label="$t('dns.settings.finalServer')"
              :text="$t('dns.settings.finalServerHelp')"
            />
          </div>
          <Select
            :disabled="saving"
            class="w-full"
            optionLabel="label"
            optionValue="value"
            v-model="settings.final"
            :options="serverOptions"
            :filter="serverOptions.length >= FILTER_THRESHOLD"
            :filterPlaceholder="$t('common.search')"
            :emptyFilterMessage="$t('common.noMatch')"
          />
        </div>

        <!-- Cache Settings -->
        <div class="border-t border-gray-200 dark:border-gray-700 pt-3">
          <h4 class="text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
            {{ $t('dns.settings.cacheHeading') }}
          </h4>

          <div class="space-y-2">
            <div class="flex items-start">
              <div class="flex items-center h-5">
                <input
                  type="checkbox"
                  id="disable_cache"
                  v-model="settings.disable_cache"
                  class="w-4 h-4 text-primary-600 bg-gray-100 border-gray-300 rounded focus:ring-primary-500 dark:focus:ring-primary-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
                />
              </div>
              <div class="ml-2">
                <div class="flex items-center gap-1">
                  <label
                    for="disable_cache"
                    class="text-sm font-medium text-gray-700 dark:text-gray-300"
                  >
                    {{ $t('dns.settings.disableCache') }}
                  </label>
                  <FieldHelp
                    :label="$t('dns.settings.disableCache')"
                    :text="$t('dns.settings.disableCacheHelp')"
                  />
                </div>
              </div>
            </div>

            <Reveal :open="!settings.disable_cache">
              <div class="flex items-start">
                <div class="flex items-center h-5">
                  <input
                    type="checkbox"
                    id="disable_expire"
                    v-model="settings.disable_expire"
                    class="w-4 h-4 text-primary-600 bg-gray-100 border-gray-300 rounded focus:ring-primary-500 dark:focus:ring-primary-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600"
                  />
                </div>
                <div class="ml-2">
                  <div class="flex items-center gap-1">
                    <label
                      for="disable_expire"
                      class="text-sm font-medium text-gray-700 dark:text-gray-300"
                    >
                      {{ $t('dns.settings.disableExpire') }}
                    </label>
                    <FieldHelp
                      :label="$t('dns.settings.disableExpire')"
                      :text="$t('dns.settings.disableExpireHelp')"
                    />
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>

        <!-- Save Button -->
        <div
          class="flex items-center justify-end gap-3 pt-3 border-t border-gray-200 dark:border-gray-700"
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
            size="sm"
            action
            :loading="saving"
          >
            {{ $t('dns.settings.save') }}
          </Button>
        </div>
      </fieldset>
      <DNSCacheAction
        v-if="admin"
        target="core"
        class="mt-3"
      />
    </Card>
  </div>
</template>
