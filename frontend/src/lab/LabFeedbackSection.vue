<script setup lang="ts">
import StatusIndicator from '../components/StatusIndicator.vue'
import { Alert, Badge, Button, Card } from '../components'
import PopConfirm from '../components/PopConfirm.vue'
import { useLabWorkspace } from './useLabWorkspace'
const { t, rows, listenerPanel, listenerOpen, overlayFeedback, alertVisible, toast } =
  useLabWorkspace()
</script>

<template>
  <section
    id="feedback"
    aria-labelledby="feedback-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        id="feedback-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.feedbackOverlays') }}
      </h2>
      <span class="text-xs text-text-secondary">{{ t('lab.04State') }}</span>
    </div>
    <Card class="space-y-4">
      <p class="text-xs text-text-secondary">
        {{ t('lab.labelsDescribeAnItemStatusUsesADotAndPlain') }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <Badge variant="primary">{{ t('lab.proxy') }}</Badge>
        <StatusIndicator variant="success">{{ t('lab.running') }}</StatusIndicator>
        <StatusIndicator variant="warning">{{ t('lab.pending') }}</StatusIndicator>
        <StatusIndicator variant="danger">{{ t('lab.stopped') }}</StatusIndicator>
        <Badge variant="info">{{ t('lab.information') }}</Badge>
        <Badge variant="secondary">{{ t('lab.metadata') }}</Badge>
      </div>
      <div class="grid gap-3 xl:grid-cols-2">
        <Alert
          type="success"
          :title="t('lab.configurationValidated')"
        >
          {{ t('lab.theSampleConfigurationIsReadyToApply') }}
        </Alert>
        <Alert
          type="warning"
          :title="t('lab.subscriptionNeedsAttention')"
        >
          {{ t('lab.oneSampleEndpointHasNotBeenChecked') }}
        </Alert>
        <Alert
          type="error"
          :title="t('lab.connectionUnavailable')"
        >
          {{ t('lab.checkTheEndpointBeforeTryingAgain') }}
        </Alert>
        <Alert
          v-if="alertVisible"
          type="info"
          :title="t('lab.localPreview')"
          closable
          @close="alertVisible = false"
        >
          {{ t('lab.theseControlsDoNotChangeYourRunningConfiguration') }}
        </Alert>
        <Button
          v-else
          variant="ghost"
          @click="alertVisible = true"
        >
          {{ t('lab.restoreInformationAlert') }}
        </Button>
      </div>
      <div class="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button
          variant="secondary"
          aria-controls="lab-listener-panel"
          :aria-expanded="listenerOpen"
          @click="listenerPanel?.toggle($event)"
        >
          {{ t('lab.configureListener') }}
        </Button>
        <Button
          variant="ghost"
          @click="
            toast.add({
              group: 'lab',
              severity: 'success',
              summary: t('lab.toastPreview'),
              detail: t('lab.aNotificationExample'),
              life: 3000,
            })
          "
        >
          {{ t('lab.previewToast') }}
        </Button>
        <PopConfirm
          message="Clear the sample outbounds?"
          :target="t('lab.designLabSamples')"
          :details="t('lab.onlyThisPageSSampleRowsWillBeRemovedReset')"
          align="left"
          :confirm-label="t('lab.clearSamples')"
          :cancel-label="t('lab.cancel')"
          @confirm="
            () => {
              rows = []
              overlayFeedback = t('lab.sampleOutboundsCleared')
            }
          "
        />
      </div>
      <p
        class="min-h-5 text-xs text-text-secondary"
        role="status"
      >
        {{ overlayFeedback || t('lab.editorsAndConfirmationsOpenBesideTheirTrigger') }}
      </p>
    </Card>
  </section>
</template>
