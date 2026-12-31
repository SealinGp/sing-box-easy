<script setup lang="ts">
import { ContextPanel } from '../../../shared/ui/volt'
import Button from '../../../shared/ui/Button.vue'
import Badge from '../../../shared/ui/Badge.vue'
import Textarea from '../../../shared/ui/Textarea.vue'
import { useOutboundImport } from './useOutboundImport'
const {
  showImportModal,
  importInput,
  parsing,
  parsedNodes,
  selectedNodes,
  importing,
  openImportModal,
  closeImportModal,
  parseSubscription,
  toggleNode,
  toggleSelectAll,
  handleImport,
  resetPreview,
  error,
  share,
} = useOutboundImport()
const importExamples = [
  'https://panel-a.example:9492/dashboard/inbounds#node-share=…',
  '{"type":"socks","tag":"relay","server":"192.0.2.10","server_port":1080}',
].join('\n\n')
defineExpose({ open: openImportModal })
</script>

<template>
  <!-- Import Modal -->
  <ContextPanel
    :visible="showImportModal"
    :draft="importInput"
    :closable="!(parsing || importing)"
    :dismissable="!(parsing || importing)"
    :close-on-escape="!(parsing || importing)"
    @update:visible="
      (v: boolean) => {
        if (!v && !parsing && !importing) closeImportModal()
      }
    "
    :header="$t('outbounds.importModal.title')"
    modal
    class="w-full max-w-2xl"
  >
    <div class="space-y-4">
      <p
        v-if="error"
        role="alert"
        class="text-sm text-danger"
      >
        {{ error }}
      </p>
      <!-- Input Section -->
      <div v-if="parsedNodes.length === 0">
        <p class="text-sm text-gray-600 dark:text-gray-400 mb-3">
          {{ $t('outbounds.importModal.instructions') }}
        </p>
        <Textarea
          v-model="importInput"
          :placeholder="importExamples"
          :label="$t('outbounds.importModal.content')"
          class="max-sm:[&_textarea]:text-[16px]!"
          :disabled="parsing"
          :rows="6"
          full-width
        />
        <div class="flex justify-end mt-3">
          <Button
            variant="primary"
            :loading="parsing"
            :disabled="parsing"
            @click="parseSubscription"
          >
            {{ parsing ? $t('outbounds.importModal.parsing') : $t('outbounds.importModal.parse') }}
          </Button>
        </div>
      </div>

      <!-- Parsed Nodes List -->
      <div v-else>
        <p
          v-if="share"
          class="mb-3 text-sm text-text-secondary"
        >
          {{ $t('outbounds.importModal.once') }}
        </p>
        <div class="flex items-center justify-between mb-3">
          <div>
            <h4 class="text-sm font-semibold text-gray-900 dark:text-gray-100">
              {{ $t('outbounds.importModal.parsedNodes') }}
              <Badge
                variant="primary"
                class="ml-2"
                size="sm"
              >
                {{ parsedNodes.length }}
              </Badge>
            </h4>
            <p class="text-xs text-gray-600 dark:text-gray-400 mt-1">
              {{ $t('outbounds.importModal.selected', { count: selectedNodes.size }) }}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            @click="toggleSelectAll"
          >
            {{
              selectedNodes.size === parsedNodes.length
                ? $t('outbounds.importModal.deselectAll')
                : $t('outbounds.importModal.selectAll')
            }}
          </Button>
        </div>

        <!-- Nodes List -->
        <div
          class="max-h-80 overflow-y-auto border border-gray-200 dark:border-gray-700 rounded-surface"
        >
          <label
            v-for="(node, index) in parsedNodes"
            :key="index"
            class="flex items-center gap-3 p-3 hover:bg-gray-50 dark:hover:bg-slate-700 border-b border-gray-100 dark:border-gray-800 last:border-0 cursor-pointer"
          >
            <input
              type="checkbox"
              :checked="selectedNodes.has(index)"
              class="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
              @change="toggleNode(index)"
              :disabled="importing"
            />
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                  {{ node.tag }}
                </p>
                <Badge
                  variant="info"
                  size="sm"
                >
                  {{ node.type }}
                </Badge>
              </div>
              <p class="text-xs text-gray-500 dark:text-gray-500 truncate">
                {{ node.server || '-' }}:{{ node.server_port || '-' }}
              </p>
            </div>
          </label>
        </div>

        <div
          class="flex flex-wrap gap-2 justify-between items-center mt-4 pt-4 border-t border-gray-200 dark:border-gray-700"
        >
          <Button
            variant="ghost"
            :disabled="importing"
            @click="resetPreview"
          >
            {{ $t('outbounds.importModal.backToInput') }}
          </Button>
          <div class="flex gap-3">
            <Button
              variant="secondary"
              :disabled="parsing || importing"
              @click="closeImportModal"
            >
              {{ $t('common.cancel') }}
            </Button>
            <Button
              variant="primary"
              :loading="importing"
              :disabled="importing || selectedNodes.size === 0"
              @click="handleImport"
            >
              {{
                importing
                  ? $t('outbounds.importModal.importing')
                  : $t('outbounds.importModal.importNodes', { count: selectedNodes.size })
              }}
            </Button>
          </div>
        </div>
      </div>
    </div>
  </ContextPanel>
</template>
