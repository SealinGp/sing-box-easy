<script lang="ts">
import { createNodeFlowPreference } from './nodeFlowPreference'
const { isCollapsed, setCollapsed } = createNodeFlowPreference()
</script>
<script setup lang="ts">
import { computed, watch } from 'vue'
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import { useRoute } from 'vue-router'
import {
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  ChevronUpIcon,
  PlusIcon,
  ArrowPathIcon,
  QueueListIcon,
  AdjustmentsHorizontalIcon,
  ServerStackIcon,
  ExclamationTriangleIcon,
} from '@heroicons/vue/24/outline'
import { FOCUS_PAGES as pages } from '../../shared/focusTarget'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import { clashEnabled, readClash } from '../clashAccess'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
const phone = usePhoneLayout()
const collapsed = computed(() => isCollapsed(phone.value))
const route = useRoute()
const active = useWorkspaceActive()
watch(
  active,
  (on) => {
    if (on && route.path !== pages.proxies) void readClash().catch(() => undefined)
  },
  { immediate: true },
)
const steps = [
  { path: pages.outbounds, label: 'nav.outbounds', short: 'nav.outbounds', icon: QueueListIcon },
  {
    path: pages.nodeRules,
    label: 'nav.nodeRules',
    short: 'nav.mobileRules',
    icon: AdjustmentsHorizontalIcon,
  },
  {
    path: pages.proxies,
    label: 'nav.liveProxies',
    short: 'nav.mobileProxies',
    icon: ServerStackIcon,
  },
]
const compactSteps = [
  { path: pages.subscriptions, label: 'nav.subscriptions', short: 'nav.mobileFeeds' },
  ...steps,
]
const link =
  'flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-control px-0.5 @2xl:min-h-9 @2xl:gap-1.5 @2xl:px-1.5 text-center font-medium hover:bg-bg-tertiary hover:text-primary focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold aria-[current=page]:text-primary'
</script>
<template>
  <nav
    :aria-label="$t('nav.nodeWorkspace')"
    class="@container mx-[var(--space-gutter)] mt-[var(--space-gutter)] rounded-surface border border-border bg-bg-secondary text-text-secondary"
  >
    <div class="flex items-center gap-1 px-1.5 text-xs @2xl:px-3 @2xl:text-sm">
      <div
        v-if="!collapsed"
        class="mx-auto flex min-w-0 max-w-5xl flex-1 flex-col items-stretch @2xl:py-1 @2xl:flex-row @2xl:items-center @2xl:gap-3"
      >
        <div class="grid grid-cols-2 items-center @2xl:flex @2xl:flex-col @2xl:items-stretch">
          <RouterLink
            :class="link"
            :to="pages.subscriptions"
          >
            <ArrowPathIcon class="size-4 shrink-0" />
            {{ $t('nav.subscriptions') }}
          </RouterLink>
          <RouterLink
            :class="link"
            :to="{ path: pages.outbounds, query: { action: 'add' } }"
            aria-current-value="false"
          >
            <PlusIcon class="size-4 shrink-0" />
            {{ $t('nav.manualAdd') }}
          </RouterLink>
        </div>
        <div
          class="relative mx-auto h-2 w-1/2 border-x border-b border-border @2xl:mx-0 @2xl:h-10 @2xl:w-3 @2xl:border-y @2xl:border-l-0"
          aria-hidden="true"
        ></div>
        <div class="flex min-w-0 flex-1 items-center justify-center">
          <template
            v-for="(step, index) in steps"
            :key="step.path"
          >
            <component
              :is="index === 1 ? ArrowsRightLeftIcon : ArrowRightIcon"
              class="size-4 shrink-0 text-text-secondary @2xl:size-5"
              :class="{ 'hidden @2xl:block': index === 0 }"
              aria-hidden="true"
            />
            <RouterLink
              :to="step.path"
              :class="[link, 'flex-1']"
            >
              <component
                :is="step.icon"
                class="hidden size-4 shrink-0 @lg:block"
              />
              <span
                v-if="step.path === pages.proxies"
                class="@lg:hidden"
              >
                {{ $t('nav.mobileProxies') }}
              </span>
              <span :class="{ 'hidden @lg:inline': step.path === pages.proxies }">
                {{ $t(step.label) }}
              </span>
              <span
                v-if="step.path === pages.proxies && clashEnabled === false"
                :title="$t('nav.clash.off')"
                class="text-warning"
              >
                <ExclamationTriangleIcon class="size-4" />
                <span class="sr-only">{{ $t('nav.clash.off') }}</span>
              </span>
            </RouterLink>
          </template>
        </div>
      </div>
      <div
        v-else
        class="flex min-w-0 flex-1 items-stretch justify-between"
        :class="phone ? 'gap-0' : 'gap-1 @lg:grid @lg:grid-cols-4'"
      >
        <template
          v-for="(step, index) in compactSteps"
          :key="step.path"
        >
          <component
            :is="index === 2 ? ArrowsRightLeftIcon : ArrowRightIcon"
            v-if="phone && index > 0"
            aria-hidden="true"
            class="size-3 shrink-0 self-center max-[360px]:size-2.5"
          />
          <RouterLink
            :class="[link, { 'flex-auto': phone }]"
            :to="step.path"
            :aria-label="$t(step.label)"
          >
            {{ $t(phone || step.path === pages.proxies ? step.short : step.label) }}
          </RouterLink>
        </template>
      </div>
      <TooltipTarget
        as="button"
        type="button"
        :text="$t(collapsed ? 'nav.showFlow' : 'nav.hideFlow')"
        :aria-label="$t(collapsed ? 'nav.showFlow' : 'nav.hideFlow')"
        :aria-expanded="!collapsed"
        class="icon-action size-11 shrink-0 @2xl:size-7"
        @click="setCollapsed(!collapsed)"
      >
        <ChevronUpIcon
          class="size-4"
          :class="{ 'rotate-180': collapsed }"
        />
      </TooltipTarget>
    </div>
  </nav>
</template>
