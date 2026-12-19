<script setup lang="ts">
import PaletteStudio from './PaletteStudio.vue'
import { ArrowPathIcon } from '@heroicons/vue/24/outline'
import { Button, Input } from '../shared/ui'
import Select from '../shared/ui/volt/Select.vue'
import Popover from '../shared/ui/volt/Popover.vue'
import Toast from '../shared/ui/volt/Toast.vue'
import LabFoundationsSection from './LabFoundationsSection.vue'
import LabFeedbackSection from './LabFeedbackSection.vue'
import LabMotionSection from './LabMotionSection.vue'
import LabNavTransitionSection from './LabNavTransitionSection.vue'
import LabComponentsSection from './LabComponentsSection.vue'
import LabWorkspaceSection from './LabWorkspaceSection.vue'
import { provideLabWorkspace } from './useLabWorkspace'
const {
  t,
  listenerPanel,
  listenerOpen,
  listenerName,
  listenerProtocol,
  overlayFeedback,
  reset,
  sections,
  preview,
  darkMode,
} = provideLabWorkspace()
</script>

<template>
  <div
    ref="preview"
    class="lab-preview liquid-app min-w-0 text-sm text-text-primary"
  >
    <div class="space-y-5">
      <div class="border-b border-border pb-3">
        <nav
          :aria-label="t('lab.labSections')"
          class="flex flex-wrap gap-1"
        >
          <a
            v-for="section in sections"
            :key="section.id"
            :href="`#${section.id}`"
            class="inline-flex items-center gap-2 rounded-control px-3 py-2 text-text-secondary transition-colors hover:bg-bg-tertiary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <component
              :is="section.icon"
              class="h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            {{ section.label }}
          </a>
        </nav>
      </div>

      <div
        id="lab-content"
        tabindex="-1"
        class="min-w-0 space-y-8 pb-8 outline-none"
      >
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="max-w-2xl">
            <h1 class="text-xl font-semibold">{{ t('lab.themeStyle') }}</h1>
            <p class="mt-2 leading-relaxed text-text-secondary">
              {{ t('lab.singBoxEasySComponentsTokensAndTypographyRenderedTogether') }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <RouterLink
              to="/lab/login"
              class="text-xs font-medium hover:text-primary"
            >
              {{ t('lab.loginPreview') }}
            </RouterLink>
            <span class="text-xs text-text-secondary">
              {{ darkMode ? t('lab.dark') : t('lab.light') }} {{ t('lab.theme') }}
            </span>
            <Button
              variant="secondary"
              size="sm"
              @click="reset"
            >
              <ArrowPathIcon
                class="h-4 w-4"
                aria-hidden="true"
              />
              {{ t('lab.resetSamples') }}
            </Button>
          </div>
        </div>
        <p
          class="rounded-control border border-border bg-bg-tertiary px-3 py-2 text-xs text-text-secondary"
        >
          {{ t('lab.theSameSurfacesContrastLoadingStatesAndMotionUsedBy') }}
        </p>

        <LabNavTransitionSection />

        <PaletteStudio />

        <LabWorkspaceSection />

        <LabComponentsSection />

        <LabMotionSection />

        <LabFeedbackSection />

        <LabFoundationsSection />
        <footer class="border-t border-border pt-4 text-xs text-text-secondary">
          {{ t('lab.vue3TailwindCss4PrimevueUnstyledHeroiconsSystemTypography') }}
        </footer>
      </div>
    </div>

    <Toast
      group="lab"
      position="top-center"
      class="lab-preview"
    />
    <Popover
      id="lab-listener-panel"
      ref="listenerPanel"
      class="lab-preview"
      aria-labelledby="lab-listener-title"
      @show="listenerOpen = true"
      @hide="listenerOpen = false"
    >
      <form
        class="space-y-4"
        @submit.prevent="
          () => {
            listenerPanel?.hide()
            overlayFeedback = t('lab.savedLocally', { name: listenerName })
          }
        "
      >
        <h3
          id="lab-listener-title"
          class="font-semibold"
        >
          {{ t('lab.sampleListener') }}
        </h3>
        <p class="text-xs text-text-secondary">
          {{ t('lab.editHereWithoutLeavingTheActionThatOpenedIt') }}
        </p>
        <Input
          v-model="listenerName"
          :label="t('lab.name')"
        />
        <div>
          <label
            for="lab-dialog-protocol"
            class="mb-1 block text-sm font-medium"
          >
            {{ t('lab.protocol') }}
          </label>
          <Select
            v-model="listenerProtocol"
            input-id="lab-dialog-protocol"
            :aria-label="t('lab.protocol')"
            :options="['Mixed', 'HTTP', 'SOCKS']"
            class="w-full"
          />
        </div>
        <div class="flex justify-end gap-2 border-t border-border pt-3">
          <Button
            variant="ghost"
            @click="listenerPanel?.hide()"
          >
            {{ t('lab.cancel') }}
          </Button>
          <Button type="submit">{{ t('lab.saveSample') }}</Button>
        </div>
      </form>
    </Popover>
  </div>
</template>

<style src="./workspace-preview.css"></style>
