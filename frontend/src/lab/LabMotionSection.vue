<script setup lang="ts">
import { Button, Card } from '../components'
import SearchPicker from '../components/SearchPicker.vue'
import { useLabWorkspace } from './useLabWorkspace'
const {
  t,
  fixtures,
  viewTabs,
  activeView,
  detailsOpen,
  pickedNode,
  viewNav,
  viewIndicator,
  stepView,
} = useLabWorkspace()
</script>

<template>
  <section
    id="motion"
    aria-labelledby="motion-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        id="motion-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.motionNavigation') }}
      </h2>
      <span class="text-xs text-text-secondary">{{ t('lab.03Continuity') }}</span>
    </div>
    <div class="grid items-start gap-4 xl:grid-cols-2">
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.switchContext') }}</h3>
        <p class="text-xs text-text-secondary">
          {{ t('lab.switchTabsQuicklyTheInterfaceKeepsRespondingWhileThePrevious') }}
        </p>
        <div
          ref="viewNav"
          role="tablist"
          :aria-label="t('lab.samplePages')"
          class="lab-view-tabs"
        >
          <span
            ref="viewIndicator"
            class="lab-view-indicator"
            aria-hidden="true"
          />
          <button
            v-for="tab in viewTabs"
            :id="`lab-tab-${tab}`"
            :key="tab"
            type="button"
            role="tab"
            :aria-selected="activeView === tab"
            :aria-controls="`lab-view-${tab}`"
            :tabindex="activeView === tab ? 0 : -1"
            class="relative z-10 rounded-control px-3 py-2 focus-visible:outline-2 focus-visible:outline-primary"
            @click="activeView = tab"
            @keydown.right.prevent="stepView(tab, 1)"
            @keydown.left.prevent="stepView(tab, -1)"
          >
            {{ tab === 'DNS' ? 'DNS' : t('lab.' + tab.toLowerCase()) }}
          </button>
        </div>
        <div class="grid">
          <Transition
            v-for="tab in viewTabs"
            :key="tab"
            name="ui-page"
          >
            <div
              v-show="activeView === tab"
              :id="`lab-view-${tab}`"
              role="tabpanel"
              :aria-labelledby="`lab-tab-${tab}`"
              :inert="activeView !== tab"
              class="col-start-1 row-start-1 min-w-0 rounded-control border border-border bg-bg-tertiary p-4"
            >
              <h4 class="font-medium">
                {{
                  tab === 'Outbounds'
                    ? t('lab.chooseAnOutbound')
                    : tab === 'DNS'
                      ? t('lab.resolveADomain')
                      : t('lab.matchARoute')
                }}
              </h4>
              <p class="mt-2 text-text-secondary">
                {{
                  tab === 'Outbounds'
                    ? t('lab.tokyoEdgeVlessReady')
                    : tab === 'DNS'
                      ? 'dns.example.com · DNS over HTTPS'
                      : t('lab.exampleOrgTokyoEdge')
                }}
              </p>
              <p class="mt-3 text-xs text-text-secondary">{{ t('lab.localSampleView') }}</p>
            </div>
          </Transition>
        </div>
      </Card>
      <Card class="space-y-4">
        <h3 class="font-semibold">{{ t('lab.searchProgressiveDisclosure') }}</h3>
        <div>
          <label
            for="lab-node-picker"
            class="mb-1 block font-medium"
          >
            {{ t('lab.findASampleNode') }}
          </label>
          <SearchPicker
            input-id="lab-node-picker"
            input-class="w-full"
            :options="fixtures.map((row) => ({ value: row.tag, label: row.tag }))"
            :placeholder="t('lab.searchSampleNodes')"
            empty-message="No matching nodes"
            @select="pickedNode = $event"
          />
          <p
            class="mt-2 text-xs text-text-secondary"
            aria-live="polite"
          >
            {{ pickedNode }}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          aria-controls="lab-details"
          :aria-expanded="detailsOpen"
          @click="detailsOpen = !detailsOpen"
        >
          {{ detailsOpen ? t('lab.hideDetails') : t('lab.showDetails') }}
        </Button>
        <div
          id="lab-details"
          class="ui-disclosure"
          :class="{ 'is-open': detailsOpen }"
          :inert="!detailsOpen"
          :aria-hidden="!detailsOpen"
        >
          <div>
            <div class="rounded-control border border-border bg-bg-tertiary p-3">
              <p class="font-medium">{{ t('lab.aReversibleInteraction') }}</p>
              <p class="mt-2 text-xs text-text-secondary">
                {{ t('lab.openAndCloseAgainMidTransitionTheSameElementReturns') }}
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  </section>
</template>
