<script setup lang="ts">
import { nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowsRightLeftIcon, GlobeAltIcon } from '@heroicons/vue/24/outline'
import Skeleton from '../components/Skeleton.vue'
import CopyIcon from '../components/CopyIcon.vue'
const { t } = useI18n()
defineProps<{
  saving: boolean
  matchText: string
  outbound: string
  profile: { servers: string[]; label: string; path: string }
  effectiveDns: string
  fallback: string
  configurationJson: string
}>()
const previewView = defineModel<'summary' | 'config'>({ required: true })
function changePreviewView(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  previewView.value =
    event.key === 'Home'
      ? 'summary'
      : event.key === 'End'
        ? 'config'
        : previewView.value === 'summary'
          ? 'config'
          : 'summary'
  nextTick(() => document.getElementById(`policy-tab-${previewView.value}`)?.focus())
}
</script>
<template>
  <aside
    class="min-w-0 border-t border-border bg-bg-tertiary p-4 sm:p-5 lg:border-l lg:border-t-0"
    :aria-label="t('lab.policyOutcome')"
    :aria-busy="saving"
  >
    <div
      role="tablist"
      :aria-label="t('lab.policyPreviewViews')"
      class="flex gap-1 border-b border-border pb-3"
      @keydown="changePreviewView"
    >
      <button
        v-for="view in [
          { id: 'summary', label: t('lab.policyPreview') },
          { id: 'config', label: t('lab.configJson') },
        ]"
        :id="`policy-tab-${view.id}`"
        :key="view.id"
        type="button"
        role="tab"
        :aria-selected="previewView === view.id"
        :aria-controls="`policy-panel-${view.id}`"
        :tabindex="previewView === view.id ? 0 : -1"
        class="rounded-control px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary"
        :class="
          previewView === view.id
            ? 'bg-bg-secondary text-text-primary'
            : 'text-text-secondary hover:bg-bg-secondary'
        "
        @click="previewView = view.id as 'summary' | 'config'"
      >
        {{ view.label }}
      </button>
    </div>
    <div
      v-show="previewView === 'summary'"
      id="policy-panel-summary"
      role="tabpanel"
      aria-labelledby="policy-tab-summary"
    >
      <div class="relative mt-5 min-h-64">
        <div
          :class="saving ? 'invisible' : ''"
          class="space-y-5"
        >
          <p class="break-words text-sm font-medium">{{ matchText }}</p>
          <div class="flex gap-3">
            <ArrowsRightLeftIcon
              class="mt-1 h-5 w-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div>
              <p class="text-xs text-text-secondary">
                {{ t('lab.trafficOutbound') }}
              </p>
              <p class="mt-1 font-semibold">{{ outbound }}</p>
            </div>
          </div>
          <div class="flex gap-3">
            <GlobeAltIcon
              class="mt-1 h-5 w-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div class="min-w-0">
              <p class="text-xs text-text-secondary">{{ t('lab.dnsResolution') }}</p>
              <p class="mt-1 font-semibold">
                {{ profile.servers.length > 1 ? t('lab.firstSuccessfulResponse') : profile.label }}
              </p>
              <p class="mt-1 break-words text-sm">
                {{ profile.servers.join(' + ') }}
              </p>
              <p class="mt-1 text-xs text-text-secondary">{{ profile.path }}</p>
            </div>
          </div>
          <p
            v-if="effectiveDns !== 'unchanged'"
            class="text-sm text-text-secondary"
          >
            {{
              fallback === 'strict'
                ? t('lab.stopIfThisProfileCannotResolveTheNameNoGeneral')
                : t('lab.continueThroughExistingDnsRulesIfThisProfileFails')
            }}
          </p>
        </div>
        <div
          v-if="saving"
          class="absolute inset-0 space-y-5"
          role="status"
        >
          <Skeleton class="h-5 w-4/5" />
          <Skeleton class="h-14 w-full" />
          <Skeleton class="h-20 w-full" />
          <p class="text-xs text-text-secondary">{{ t('lab.addingToPreview') }}</p>
        </div>
      </div>
      <div class="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-text-secondary">
        <p class="font-semibold text-text-primary">
          {{ t('lab.proposedConfiguration') }}
        </p>
        <p class="mt-2">{{ t('lab.generateANewRouteAndWhenSelectedADnsRule') }}</p>
        <p class="mt-2">
          {{ t('lab.insertBeforeApplicableCatchAllRulesPreservingDnsInterceptionAnd') }}
        </p>
      </div>
    </div>
    <section
      v-show="previewView === 'config'"
      id="policy-panel-config"
      role="tabpanel"
      aria-labelledby="policy-tab-config"
      class="mt-5 min-w-0"
    >
      <div class="flex items-center justify-between gap-3">
        <h4 class="font-semibold">{{ t('lab.configJsonProposedAdditions') }}</h4>
        <CopyIcon
          v-if="configurationJson"
          :text="configurationJson"
          :label="t('lab.copyProposedConfiguration')"
        />
      </div>
      <p class="mt-2 text-xs text-text-secondary">
        {{ t('lab.theseAreNewRulesNotAReplacementForTheExisting') }}
      </p>
      <p
        v-if="!configurationJson"
        class="mt-3 text-sm text-text-secondary"
        role="status"
      >
        {{ t('lab.completeValidMatchConditionsToSeeTheGeneratedConfiguration') }}
      </p>
      <pre
        v-else
        data-config-preview
        tabindex="0"
        :aria-label="t('lab.proposedConfigurationJson')"
        class="mt-3 max-h-[32rem] overflow-auto rounded-control border border-border bg-bg-tertiary p-3 text-xs leading-relaxed"
      ><code>{{ configurationJson }}</code></pre>
      <p
        v-if="configurationJson && effectiveDns === 'unchanged'"
        class="mt-2 text-xs text-text-secondary"
      >
        {{ t('lab.dnsIsUnchangedOnlyRouteRulesAdditionsAreShown') }}
      </p>
      <p
        v-else-if="configurationJson"
        class="mt-2 text-xs text-text-secondary"
      >
        {{
          fallback === 'strict'
            ? t('lab.theFinalMatchingRejectRulePreventsGeneralFallbackIfNo')
            : t('lab.noRejectGuardIsAddedUnmatchedResponsesFallThroughTo')
        }}
      </p>
    </section>
  </aside>
</template>
