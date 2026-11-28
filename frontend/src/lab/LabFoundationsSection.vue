<script setup lang="ts">
import { Card } from '../components'
import { useLabWorkspace } from './useLabWorkspace'
const { t, colors, metrics, tokenValues, fontFamily } = useLabWorkspace()
</script>

<template>
  <section
    id="foundations"
    aria-labelledby="foundations-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        id="foundations-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.foundations') }}
      </h2>
      <span class="text-xs text-text-secondary">{{ t('lab.05TokensType') }}</span>
    </div>
    <Card class="space-y-4">
      <div>
        <h3 class="font-semibold">{{ t('lab.colorRoles') }}</h3>
        <p class="mt-1 text-xs text-text-secondary">
          {{ t('lab.valuesReadFromTheActiveStylesheetAppearanceFollowsYourSystem') }}
        </p>
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div
          v-for="color in colors"
          :key="color.token"
          class="min-w-0"
        >
          <div
            class="mb-2 h-12 rounded-control border border-border"
            :style="{ background: `var(${color.token})` }"
          />
          <p class="font-medium">{{ color.label }}</p>
          <code class="mt-1 block break-all text-xs text-text-secondary">
            {{ color.token }}
          </code>
          <span class="mt-1 block break-all font-mono text-xs text-text-secondary">
            {{ tokenValues[color.token] }}
          </span>
        </div>
      </div>
    </Card>
    <div class="grid items-start gap-4 xl:grid-cols-2">
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.typography') }}</h3>
        <div class="space-y-3">
          <div class="border-b border-border pb-3">
            <p class="text-3xl font-semibold">{{ t('lab.networkOverview') }}</p>
            <code class="text-xs text-text-secondary">{{ t('lab.text3xlPageHeading') }}</code>
          </div>
          <div class="border-b border-border pb-3">
            <p class="text-lg font-semibold">{{ t('lab.outboundConfiguration') }}</p>
            <code class="text-xs text-text-secondary">
              {{ t('lab.textLgSectionHeading') }}
            </code>
          </div>
          <div>
            <p class="text-sm">{{ t('lab.routeTrafficThroughTheSelectedOutbound') }}</p>
            <code class="text-xs text-text-secondary">{{ t('lab.textSmBodyControls') }}</code>
          </div>
          <div>
            <p class="text-xs text-text-secondary">
              {{ t('lab.updatedJustNow3SampleEndpoints') }}
            </p>
            <code class="text-xs text-text-secondary">
              {{ t('lab.textXsSupportingText') }}
            </code>
          </div>
          <p class="font-mono text-sm tabular-nums">192.0.2.10:443 · 24.8 MB/s</p>
        </div>
        <p class="break-words border-t border-border pt-3 text-xs text-text-secondary">
          {{ fontFamily }}
        </p>
      </Card>
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.surfacesSpacing') }}</h3>
        <div class="grid grid-cols-2 gap-3">
          <div class="liquid-glass rounded-surface p-4">
            <p class="font-medium">{{ t('lab.restingSurface') }}</p>
            <code class="mt-1 block text-xs text-text-secondary">liquid-glass</code>
          </div>
          <div class="liquid-glass-float rounded-surface p-4">
            <p class="font-medium">{{ t('lab.floatingSurface') }}</p>
            <code class="mt-1 block text-xs text-text-secondary">liquid-glass-float</code>
          </div>
        </div>
        <dl class="divide-y divide-border">
          <div
            v-for="metric in metrics"
            :key="metric.token"
            class="flex items-center justify-between gap-3 py-2"
          >
            <dt>{{ metric.label }}</dt>
            <dd class="font-mono text-xs text-text-secondary">
              {{ tokenValues[metric.token] }}
            </dd>
          </div>
        </dl>
        <p class="text-xs text-text-secondary">
          {{ t('lab.focusHoverDisabledStatesAndReducedMotionComeFromThe') }}
        </p>
      </Card>
    </div>
  </section>
</template>
