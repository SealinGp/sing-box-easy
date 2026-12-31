<script setup lang="ts">
import { useWorkspaceActive } from './workspaceContext'
const workspaceActive = useWorkspaceActive()
import { XMarkIcon, ClipboardDocumentIcon } from '@heroicons/vue/24/outline'
import { useI18n } from 'vue-i18n'
import TooltipTarget from './TooltipTarget.vue'

withDefaults(defineProps<{ count: number; busy?: boolean; copied?: boolean; error?: string }>(), {
  busy: false,
})
defineEmits<{ clear: []; copy: [] }>()
const { t } = useI18n()
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-[opacity,translate] duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] motion-reduce:transition-none"
      leave-active-class="transition-[opacity,translate] duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] motion-reduce:transition-none"
      enter-from-class="opacity-0 translate-y-2.5"
      leave-to-class="opacity-0 translate-y-2.5"
    >
      <section
        v-if="count && workspaceActive"
        class="selection-dock fixed z-40 left-1/2 bottom-[max(20px,env(safe-area-inset-bottom))] -translate-x-1/2 w-max max-w-[calc(100vw-24px)] rounded-[18px] border border-border px-3 py-2 text-text-primary shadow-[0_12px_40px_#0003] [&_.collection-tool:disabled]:opacity-45 [&_.collection-tool:disabled]:cursor-wait liquid-glass-float"
        role="region"
        :aria-label="t('common.collection.actions')"
        :aria-busy="busy"
      >
        <div class="flex min-w-0 items-center gap-3 max-[520px]:flex-wrap max-[520px]:gap-2">
          <span
            class="shrink-0 text-sm font-medium"
            role="status"
          >
            {{ t('common.collection.selected', { count }) }}
          </span>
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-3 max-[520px]:gap-2">
            <slot>
              <TooltipTarget
                as="button"
                type="button"
                class="collection-tool"
                :disabled="busy"
                :text="copied ? t('common.copied') : t('common.copy')"
                :aria-label="t('common.copy')"
                @click="$emit('copy')"
              >
                <ClipboardDocumentIcon aria-hidden="true" />
                <span
                  v-if="copied"
                  role="status"
                >
                  {{ t('common.copied') }}
                </span>
              </TooltipTarget>
            </slot>
            <slot name="extra" />
          </div>
          <TooltipTarget
            as="button"
            type="button"
            class="collection-tool shrink-0"
            :disabled="busy"
            :text="t('common.collection.clear')"
            :aria-label="t('common.collection.clear')"
            @click="$emit('clear')"
          >
            <XMarkIcon aria-hidden="true" />
          </TooltipTarget>
        </div>
        <p
          v-if="error"
          role="alert"
          class="px-2 pb-1 text-sm text-red-600 dark:text-red-400"
        >
          {{ error }}
        </p>
      </section>
    </Transition>
  </Teleport>
</template>
