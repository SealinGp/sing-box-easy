<script setup lang="ts">
import SplitEditor from '../../../shared/ui/editor/SplitEditor.vue'

import { computed } from 'vue'
import { createDraft, subscriptionPayload } from './subscriptionDraft'
import type { Subscription } from '../model'
import Button from '../../../shared/ui/Button.vue'
import Input from '../../../shared/ui/Input.vue'
import FieldHelp from '../../../shared/ui/FieldHelp.vue'
import Reveal from '../../../shared/ui/Reveal.vue'
import { Select } from '../../../shared/ui/volt'
import type { useSubscriptionEditor } from './useSubscriptionEditor'

const { editor, subscriptions } = defineProps<{
  editor: ReturnType<typeof useSubscriptionEditor>
  subscriptions: Subscription[]
}>()
const {
  formData,
  editingSubscription,
  open,
  fetchModeOptions,
  formErrors,
  isSaving,
  isFormValid,
  isEditing,
  modalTitle,
  showModal,
  saveError,
  saveSubscription,
  setVisible,
} = editor
const editorItems = computed(() =>
  subscriptions.map((item) => ({
    id: String(item.id),
    title: item.name,
    type: item.fetch_mode || 'direct',
    source: createDraft(item),
    select: () => open(item),
  })),
)
function resetEditor() {
  formErrors.value = {}
  saveError.value = ''
}
</script>
<template>
  <SplitEditor
    :visible="showModal"
    v-model:draft="formData"
    :preview="subscriptionPayload(formData)"
    :active-id="editingSubscription ? String(editingSubscription.id) : undefined"
    :items="editorItems"
    :create="open"
    :busy="isSaving"
    @update:visible="setVisible"
    :error="saveError"
    @reset="resetEditor"
    :header="modalTitle"
  >
    <form @submit.prevent="saveSubscription">
      <fieldset
        :disabled="isSaving"
        class="grid min-w-0 gap-6 @min-[46rem]/editor:grid-cols-2"
      >
        <section class="grid min-w-0 content-start gap-4">
          <h3 class="text-lg font-semibold">{{ $t('editor.source') }}</h3>
          <Input
            v-model="formData.name"
            :label="$t('subscriptions.form.name')"
            :placeholder="$t('subscriptions.form.namePlaceholder')"
            required
            :error="formErrors.name"
          />

          <Input
            v-model="formData.url"
            :label="$t('subscriptions.form.url')"
            type="url"
            placeholder="https://example.com/subscription"
            required
            :error="formErrors.url"
          />

          <!--
            Optional, and usually filled in for you: a refresh takes the site
            from the feed when the provider reports one. Editing it here pins
            it — later refreshes leave a non-empty value alone.
          -->
          <Input
            v-model="formData.official_url"
            :label="$t('subscriptions.form.officialUrl')"
            type="url"
            placeholder="https://example.com"
            :error="formErrors.official_url"
            :hint="$t('subscriptions.form.officialUrlHint')"
          />

          <!-- Update method — for censored networks where direct fetch is
               DNS-poisoned or reset. -->
          <div>
            <div class="flex items-center gap-1">
              <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                {{ $t('subscriptions.form.fetchMode') }}
              </label>
              <FieldHelp
                :label="$t('subscriptions.form.fetchMode')"
                :text="$t('subscriptions.form.fetchModeHint')"
              />
            </div>
            <Select
              :disabled="isSaving"
              class="w-full"
              v-model="formData.fetch_mode"
              :options="fetchModeOptions"
              optionLabel="label"
              optionValue="value"
              :placeholder="$t('subscriptions.form.fetchModeDirect')"
            />
          </div>

          <Reveal :open="formData.fetch_mode === 'proxy'">
            <Input
              v-model="formData.proxy_url"
              :label="$t('subscriptions.form.proxyUrl')"
              placeholder="socks5://127.0.0.1:7893"
              :hint="$t('subscriptions.form.proxyUrlHint')"
            />
          </Reveal>
        </section>
        <section class="grid min-w-0 content-start gap-4">
          <h3 class="text-lg font-semibold">{{ $t('editor.refresh') }}</h3>
          <div class="flex flex-wrap items-center gap-4">
            <label class="flex items-center">
              <input
                v-model="formData.auto_update"
                type="checkbox"
                class="rounded border-gray-300 dark:border-gray-600 text-primary-600 focus:ring-primary-500 dark:bg-gray-700"
              />
              <span class="ml-2 text-sm text-gray-700 dark:text-gray-300">
                {{ $t('subscriptions.form.autoUpdate') }}
              </span>
            </label>

            <Reveal
              :open="formData.auto_update"
              class="flex-1 min-w-32"
            >
              <Input
                v-model="formData.update_interval"
                :label="$t('subscriptions.form.updateInterval')"
                placeholder="24h"
                class="flex-1"
                :error="formErrors.update_interval"
                :hint="$t('subscriptions.form.updateIntervalHint')"
              />
            </Reveal>
          </div>

          <!--
            Quality probing. The URL is per-subscription because a provider
            whose nodes cannot reach Google reads as 0% available against
            gstatic while working perfectly — the operator has to be able to
            point the test somewhere the feed can actually get to.
          -->
          <div class="border-t border-gray-100 pt-4 dark:border-gray-700">
            <div class="flex items-center gap-1">
              <label class="flex items-center">
                <input
                  v-model="formData.probe_enabled"
                  type="checkbox"
                  class="rounded border-gray-300 dark:border-gray-600 text-primary-600 focus:ring-primary-500 dark:bg-gray-700"
                />
                <span class="ml-2 text-sm text-gray-700 dark:text-gray-300">
                  {{ $t('subProbe.form.enabled') }}
                </span>
              </label>
              <FieldHelp
                :label="$t('subProbe.form.enabled')"
                :text="$t('subProbe.form.enabledHint')"
              />
            </div>

            <Reveal :open="formData.probe_enabled">
              <Input
                v-model="formData.probe_url"
                class="mt-3"
                :label="$t('subProbe.form.url')"
                placeholder="https://www.gstatic.com/generate_204"
                :error="formErrors.probe_url"
                :hint="$t('subProbe.form.urlHint')"
              />
            </Reveal>
          </div>
        </section>
      </fieldset>
    </form>

    <template #footer="{ blocked: editorBlocked }">
      <Button
        variant="secondary"
        :disabled="isSaving"
        @click="setVisible(false)"
      >
        {{ $t('common.cancel') }}
      </Button>
      <Button
        :loading="isSaving"
        :disabled="editorBlocked || !isFormValid"
        @click="saveSubscription"
      >
        {{ isEditing ? $t('common.update') : $t('common.add') }}
      </Button>
    </template>
  </SplitEditor>
</template>
