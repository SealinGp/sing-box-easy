<script setup lang="ts">
import { PlusIcon } from '@heroicons/vue/24/outline'
import { Button, Card, CopyIcon, Input, Skeleton, Textarea } from '../shared/ui'
import Chips from '../shared/ui/volt/Chips.vue'
import MultiSelect from '../shared/ui/volt/MultiSelect.vue'
import { useLabWorkspace } from './useLabWorkspace'
const { t, domains, networks, notes, actionFeedback, sampleLoading, simulateRequest, notify } =
  useLabWorkspace()
</script>

<template>
  <section
    id="components"
    aria-labelledby="components-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        id="components-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.components') }}
      </h2>
      <span class="text-xs text-text-secondary">{{ t('lab.02Controls') }}</span>
    </div>
    <div class="grid items-start gap-4 xl:grid-cols-2">
      <Card class="space-y-5">
        <div>
          <h3 class="font-semibold">{{ t('lab.buttons') }}</h3>
          <p class="mt-1 text-xs text-text-secondary">
            {{ t('lab.variantsSizesAndInteractiveStatesFromButtonVue') }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button @click="notify(t('lab.primaryAction'), 'info')">
            {{ t('lab.primary') }}
          </Button>
          <Button
            variant="secondary"
            @click="notify(t('lab.secondaryAction'), 'info')"
          >
            {{ t('lab.secondary') }}
          </Button>
          <Button
            variant="ghost"
            @click="notify(t('lab.ghostAction'), 'info')"
          >
            {{ t('lab.ghost') }}
          </Button>
          <Button
            variant="success"
            @click="notify(t('lab.successAction'))"
          >
            {{ t('lab.success') }}
          </Button>
          <Button
            variant="danger"
            @click="notify(t('lab.dangerAction'), 'error')"
          >
            {{ t('lab.danger') }}
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Button
            variant="secondary"
            size="sm"
            @click="notify(t('lab.smallButton'), 'info')"
          >
            {{ t('lab.small') }}
          </Button>
          <Button
            variant="secondary"
            @click="notify(t('lab.mediumButton'), 'info')"
          >
            {{ t('lab.medium') }}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            @click="notify(t('lab.largeButton'), 'info')"
          >
            {{ t('lab.large') }}
          </Button>
          <Button
            variant="secondary"
            pill
            :aria-label="t('lab.previewIconButton')"
            @click="notify(t('lab.iconButton'), 'info')"
          >
            <PlusIcon
              class="h-4 w-4"
              aria-hidden="true"
            />
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Button
            :loading="sampleLoading"
            @click="simulateRequest"
          >
            {{ t('lab.simulateRequest') }}
          </Button>
          <Button disabled>{{ t('lab.disabled') }}</Button>
          <Button
            variant="ghost"
            size="sm"
            action
            @click="notify(t('lab.tableAction'), 'info')"
          >
            {{ t('lab.tableAction') }}
          </Button>
        </div>
        <p
          class="min-h-5 text-xs text-text-secondary"
          :class="actionFeedback.severity === 'error' ? 'text-danger' : ''"
          role="status"
        >
          {{ actionFeedback.summary }}
        </p>
      </Card>
      <Card class="space-y-4">
        <div>
          <h3 class="font-semibold">{{ t('lab.formStates') }}</h3>
          <p class="mt-1 text-xs text-text-secondary">
            {{ t('lab.sharedInputSurfacesValidationAndKeyboardBehavior') }}
          </p>
        </div>
        <Input
          :label="t('lab.default')"
          :placeholder="t('lab.enterAValue')"
          :hint="t('lab.helperTextStaysConnectedToItsInput')"
        />
        <Input
          :label="t('lab.invalid')"
          model-value="70000"
          error="Use a port between 1 and 65535"
        />
        <Input
          :label="t('lab.disabled')"
          model-value="Managed by configuration"
          disabled
        />
      </Card>
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.multiValueControls') }}</h3>
        <div>
          <label
            id="lab-domains-label"
            class="mb-1 block font-medium"
          >
            {{ t('lab.domainMatchers') }}
          </label>
          <Chips
            v-model="domains"
            aria-labelledby="lab-domains-label"
            :placeholder="t('lab.addADomain')"
          />
          <p class="mt-1 text-xs text-text-secondary">
            {{ t('lab.pasteAndEditADomainThenPressEnterToAdd') }}
          </p>
        </div>
        <div>
          <label
            for="lab-networks"
            class="mb-1 block font-medium"
          >
            {{ t('lab.networks') }}
          </label>
          <MultiSelect
            v-model="networks"
            input-id="lab-networks"
            :options="['TCP', 'UDP']"
            :placeholder="t('lab.selectNetworks')"
            class="w-full"
          />
        </div>
      </Card>
      <Card class="space-y-4">
        <div>
          <h3 class="font-semibold">{{ t('lab.stableLoading') }}</h3>
          <p class="mt-1 text-xs text-text-secondary">
            {{ t('lab.theFieldKeepsItsDimensionsWhileAPlaceholderReplacesIts') }}
          </p>
        </div>
        <div
          :aria-busy="sampleLoading"
          class="space-y-2"
        >
          <div class="relative">
            <Input
              :label="t('lab.resolverResult')"
              model-value="192.0.2.10"
              :disabled="sampleLoading"
              :class="sampleLoading ? 'lab-loading-field' : ''"
            />
            <Skeleton
              v-if="sampleLoading"
              class="absolute inset-x-0 bottom-0 h-8"
            />
          </div>
          <p
            class="text-xs text-text-secondary"
            role="status"
          >
            {{ sampleLoading ? t('lab.loadingSampleResult') : t('lab.sampleResultReady') }}
          </p>
        </div>
        <Button
          variant="secondary"
          :loading="sampleLoading"
          @click="simulateRequest"
        >
          {{ t('lab.simulateRequest') }}
        </Button>
      </Card>
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.textIdentifiers') }}</h3>
        <Textarea
          v-model="notes"
          :label="t('lab.notes')"
          :rows="3"
          :hint="t('lab.theSameTextareaUsedInConfigurationForms')"
        />
        <div
          class="flex items-center justify-between gap-3 rounded-control border border-border bg-bg-tertiary px-3 py-2"
        >
          <code class="min-w-0 break-all text-xs">https://example.com/subscription</code>
          <CopyIcon
            text="https://example.com/subscription"
            :label="t('lab.copySampleSubscriptionUrl')"
          />
        </div>
      </Card>
    </div>
  </section>
</template>
