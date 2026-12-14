<script setup lang="ts">
import ProxyLink from '../../../shared/ui/ProxyLink.vue'
import IconButton from '../../../shared/ui/IconButton.vue'
import { Button, Alert, Card, Badge } from '../../../shared/ui'
import { Select } from '../../../shared/ui/volt'
import { InformationCircleIcon } from '@heroicons/vue/24/outline'
const emit = defineEmits<{ applied: [] }>()
import { useDNSPresets } from './useDNSPresets'
const {
  loading,
  saving,
  error,
  success,
  selectedPreset,
  enableFakeIP,
  enableHosts,
  hostEntries,
  newHostDomain,
  newHostIP,
  strategyOptions,
  selectedStrategy,
  dnsPresets,
  addHostEntry,
  removeHostEntry,
  getHostIPDisplay,
  saveDNSConfig,
} = useDNSPresets(() => emit('applied'))
</script>

<template>
  <div class="space-y-4">
    <!-- 成功提示 -->
    <Alert
      v-if="success"
      type="success"
      :title="$t('setup.dns.successTitle')"
    >
      {{ $t('setup.dns.successDesc') }}
    </Alert>

    <!-- 错误提示 -->
    <Alert
      v-if="error"
      type="error"
      closable
      @close="error = ''"
    >
      {{ error }}
    </Alert>

    <!-- DNS 预设方案选择 -->
    <Card>
      <div class="space-y-4">
        <div>
          <h3 class="text-lg font-semibold text-gray-900 mb-2 dark:text-gray-100">
            {{ $t('setup.dns.selectHeading') }}
          </h3>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ $t('setup.dns.selectDesc') }}
          </p>
        </div>

        <!-- 预设方案列表 -->
        <div class="space-y-3">
          <div
            v-for="preset in dnsPresets"
            :key="preset.id"
            class="flex items-start gap-3 p-4 border border-gray-200 rounded-control hover:border-primary-300 hover:bg-primary-50 cursor-pointer transition-colors"
            :class="{ 'border-primary-500 bg-primary-50': selectedPreset === preset.id }"
            @click="!loading && !saving && !success && (selectedPreset = preset.id)"
          >
            <input
              type="radio"
              name="DNSPresets-preset"
              :aria-label="preset.name"
              :checked="selectedPreset === preset.id"
              class="w-4 h-4 text-primary-600 border-gray-300 mt-0.5"
              :disabled="loading || saving || success"
              @click.stop="selectedPreset = preset.id"
            />
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <p class="text-sm font-medium text-gray-900 dark:text-gray-100">
                  {{ preset.name }}
                </p>
                <Badge
                  v-if="preset.id === 'smart'"
                  variant="primary"
                  size="sm"
                >
                  {{ $t('setup.dns.recommended') }}
                </Badge>
              </div>
              <p class="text-xs text-gray-600 mt-1 dark:text-gray-400">{{ preset.description }}</p>
              <div class="space-y-1 mt-2">
                <div
                  v-for="server in preset.servers"
                  :key="server.tag"
                  class="text-xs text-gray-700 dark:text-gray-300"
                >
                  <span class="font-medium">{{ server.tag }}</span>
                  <span class="text-gray-500">({{ server.type || $t('setup.dns.legacy') }})</span>
                  <span
                    v-if="'server' in server"
                    class="text-gray-600 dark:text-gray-400"
                  >
                    : {{ server.server }}
                    <span
                      v-if="
                        'server_port' in server &&
                        server.server_port !== 53 &&
                        server.server_port !== 853
                      "
                    >
                      :{{ server.server_port }}
                    </span>
                  </span>
                  <span
                    v-else-if="'address' in server"
                    class="text-gray-600 dark:text-gray-400"
                  >
                    : {{ server.address }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>

    <!-- Hosts DNS 配置 -->
    <Card>
      <div class="space-y-4">
        <div>
          <h3 class="text-lg font-semibold text-gray-900 mb-2 dark:text-gray-100">
            {{ $t('setup.dns.hostsHeading') }}
          </h3>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ $t('setup.dns.hostsDesc') }}
          </p>
        </div>

        <div class="flex items-center space-x-3 p-4 bg-gray-50 rounded-surface dark:bg-slate-800">
          <input
            v-model="enableHosts"
            type="checkbox"
            id="enable-hosts"
            class="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
            :disabled="loading || saving || success"
          />
          <label
            for="enable-hosts"
            class="flex-1 cursor-pointer"
          >
            <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
              {{ $t('setup.dns.enableHosts') }}
            </span>
            <p class="text-xs text-gray-500 mt-0.5">
              {{ $t('setup.dns.enableHostsDesc') }}
            </p>
          </label>
        </div>

        <div
          v-if="enableHosts"
          class="space-y-3"
        >
          <!-- Add new host entry -->
          <div
            class="p-4 bg-primary-50 border border-primary-200 rounded-surface dark:bg-primary-950/30"
          >
            <p class="text-sm font-medium text-gray-900 mb-3 dark:text-gray-100">
              {{ $t('setup.dns.addHostEntry') }}
            </p>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1 dark:text-gray-300">
                  {{ $t('setup.dns.domain') }}
                </label>
                <input
                  v-model="newHostDomain"
                  type="text"
                  :placeholder="$t('setup.dns.domainPlaceholder')"
                  class="w-full px-3 py-2 border border-gray-300 rounded-control text-sm focus:ring-primary-500 focus:border-primary-500"
                  :disabled="saving || success"
                  @keyup.enter="addHostEntry"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-gray-700 mb-1 dark:text-gray-300">
                  {{ $t('setup.dns.ipAddresses') }}
                  <span class="text-gray-500 font-normal">
                    {{ $t('setup.dns.ipAddressesHint') }}
                  </span>
                </label>
                <div class="flex gap-2">
                  <input
                    v-model="newHostIP"
                    type="text"
                    :placeholder="$t('setup.dns.ipPlaceholder')"
                    class="flex-1 px-3 py-2 border border-gray-300 rounded-control text-sm focus:ring-primary-500 focus:border-primary-500"
                    :disabled="saving || success"
                    @keyup.enter="addHostEntry"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    :disabled="!newHostDomain || !newHostIP || saving || success"
                    @click="addHostEntry"
                  >
                    {{ $t('setup.dns.add') }}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <!-- Host entries list -->
          <div
            v-if="Object.keys(hostEntries).length > 0"
            class="space-y-2"
          >
            <p class="text-sm font-medium text-gray-900 dark:text-gray-100">
              {{ $t('setup.dns.hostEntries') }}
            </p>
            <div class="space-y-2">
              <div
                v-for="(value, domain) in hostEntries"
                :key="domain"
                class="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-surface"
              >
                <div class="flex-1 min-w-0">
                  <p class="text-sm font-medium text-gray-900 truncate dark:text-gray-100">
                    {{ domain }}
                  </p>
                  <p class="text-xs text-gray-600 truncate dark:text-gray-400">
                    {{ getHostIPDisplay(value) }}
                  </p>
                </div>
                <IconButton
                  action="delete"
                  :disabled="saving || success"
                  @click="removeHostEntry(domain)"
                />
              </div>
            </div>
          </div>

          <Alert
            v-else
            type="info"
            :title="$t('setup.dns.noEntriesTitle')"
          >
            {{ $t('setup.dns.noEntriesDesc') }}
          </Alert>
        </div>
      </div>
    </Card>

    <!-- DNS 策略 -->
    <Card>
      <div class="space-y-4">
        <div>
          <h3 class="text-lg font-semibold text-gray-900 mb-2 dark:text-gray-100">
            {{ $t('setup.dns.strategyHeading') }}
          </h3>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ $t('setup.dns.strategyDesc') }}
          </p>
        </div>

        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          {{ $t('setup.dns.queryStrategy') }}
        </label>
        <Select
          class="w-full"
          v-model="selectedStrategy"
          :options="strategyOptions"
          optionLabel="label"
          optionValue="value"
          :disabled="loading || saving || success"
        />
      </div>
    </Card>

    <!-- FakeIP 配置 -->
    <Card>
      <div class="space-y-4">
        <div>
          <h3 class="text-lg font-semibold text-gray-900 mb-2 dark:text-gray-100">
            {{ $t('setup.dns.fakeipHeading') }}
          </h3>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ $t('setup.dns.fakeipDesc') }}
          </p>
        </div>

        <div class="flex items-center space-x-3 p-4 bg-gray-50 rounded-surface dark:bg-slate-800">
          <input
            v-model="enableFakeIP"
            type="checkbox"
            id="enable-fakeip"
            class="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
            :disabled="loading || saving || success"
          />
          <label
            for="enable-fakeip"
            class="flex-1 cursor-pointer"
          >
            <span class="text-sm font-medium text-gray-900 dark:text-gray-100">
              {{ $t('setup.dns.enableFakeip') }}
            </span>
            <p class="text-xs text-gray-500 mt-0.5">
              {{ $t('setup.dns.enableFakeipDesc') }}
            </p>
          </label>
        </div>

        <Alert
          v-if="enableFakeIP"
          type="info"
          :title="$t('setup.dns.fakeipEnabledTitle')"
        >
          {{ $t('setup.dns.fakeipEnabledDesc') }}
        </Alert>
      </div>
    </Card>

    <!-- 操作按钮 -->
    <div class="flex gap-3">
      <Button
        variant="primary"
        :loading="saving"
        :disabled="saving || success"
        @click="saveDNSConfig"
      >
        {{
          success
            ? $t('workspace.presets.applied')
            : saving
              ? $t('common.saving')
              : $t('workspace.presets.apply')
        }}
      </Button>
    </div>

    <!-- 说明信息 -->
    <Card
      padding="sm"
      class="bg-primary-50 border-primary-200 dark:bg-primary-950/30"
    >
      <div class="flex items-start space-x-3">
        <InformationCircleIcon class="h-5 w-5 text-primary-600 flex-shrink-0 mt-0.5" />
        <div class="text-sm text-primary-900 space-y-2 dark:text-primary-200">
          <p class="font-medium">{{ $t('setup.dns.aboutHeading') }}</p>
          <ul class="list-disc list-inside space-y-1 ml-2 text-primary-800 dark:text-primary-300">
            <li>
              <strong>{{ $t('setup.dns.aboutSmartLabel') }}</strong>
              {{ $t('setup.dns.aboutSmart') }}
            </li>
            <li>
              <strong>{{ $t('setup.dns.aboutSingleLabel') }}</strong>
              {{ $t('setup.dns.aboutSingle') }}
            </li>
            <li>
              <strong>{{ $t('setup.dns.aboutChinaLabel') }}</strong>
              {{ $t('setup.dns.aboutChina') }}
            </li>
            <li>
              <strong>{{ $t('setup.dns.aboutFakeipLabel') }}</strong>
              {{ $t('setup.dns.aboutFakeip') }}
            </li>
            <li>
              <strong>{{ $t('setup.dns.aboutStrategyLabel') }}</strong>
              {{ $t('setup.dns.aboutStrategy') }}
            </li>
          </ul>
          <p class="mt-2 text-xs text-primary-700">
            {{ $t('setup.dns.tip') }}
          </p>
        </div>
      </div>
    </Card>

    <!-- DNS 服务器详情 -->
    <Card
      padding="sm"
      class="bg-gray-50 dark:bg-slate-800"
    >
      <div class="text-sm text-gray-600 space-y-2 dark:text-gray-400">
        <p class="font-medium text-gray-900 dark:text-gray-100">
          {{ $t('setup.dns.selectedHeading') }}
        </p>
        <ul class="list-disc list-inside space-y-1 ml-2">
          <li
            v-for="server in dnsPresets.find((p) => p.id === selectedPreset)?.servers"
            :key="server.tag"
          >
            <strong>{{ server.tag }}</strong>
            <span class="text-gray-500">({{ server.type || $t('setup.dns.legacy') }})</span>
            :
            <span v-if="'server' in server">
              {{ server.server }}
              <span v-if="'server_port' in server">:{{ server.server_port }}</span>
            </span>
            <span v-else-if="'address' in server">
              {{ server.address }}
            </span>
            <span
              v-if="'detour' in server && server.detour"
              class="text-gray-500"
            >
              (
              <ProxyLink :tag="server.detour">
                {{ $t('setup.dns.via', { detour: server.detour }) }}
              </ProxyLink>
              )
            </span>
          </li>
          <li v-if="enableHosts && Object.keys(hostEntries).length > 0">
            <strong>local-hosts</strong>
            <span class="text-gray-500">(hosts)</span>
            :
            {{
              Object.keys(hostEntries).length > 1
                ? $t('setup.dns.customHosts', { count: Object.keys(hostEntries).length })
                : $t('setup.dns.customHost', { count: Object.keys(hostEntries).length })
            }}
          </li>
        </ul>
      </div>
    </Card>
  </div>
</template>
