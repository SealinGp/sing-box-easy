<script lang="ts">
import type { IndicatorPlacement as Placement } from './useNavIndicator'
/** Last underline position per tab set, shared by every bar showing that set. */
const lastPlacement = new Map<string, Placement>()
</script>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useNavIndicator } from './useNavIndicator'
import { useWorkspaceActive } from './workspaceContext'
import { useRoute } from 'vue-router'
import PageTransition from './PageTransition.vue'

interface Tab {
  path: string
  label: string
}

const props = defineProps<{
  tabs: Tab[]
  /** The sidebar already exposes these section routes on desktop. */
  sidebarNavigation?: boolean
}>()

const route = useRoute()
const nav = ref<HTMLElement | null>(null)
const indicator = ref<HTMLElement | null>(null)
const { measure, snapshot, slideFrom } = useNavIndicator({
  scroller: nav,
  content: nav,
  indicator,
  selector: '[aria-current="page"]',
})
watch([() => route.path, () => props.tabs], measure, { deep: true, flush: 'post' })

// Each sub-tab is its own workspace page, so a switch replaces this bar with an
// identical one. Hand the underline over: the hidden bar records where it was,
// the shown bar starts there and slides to its own tab.
const group = () => props.tabs.map((tab) => tab.path).join('|')
const active = useWorkspaceActive()
watch(
  active,
  (shown) => {
    const placement = shown ? null : snapshot()
    if (placement) lastPlacement.set(group(), placement)
  },
  { flush: 'sync' },
)
function continueUnderline() {
  const from = lastPlacement.get(group())
  if (from) slideFrom(from)
}
watch(active, (shown) => shown && continueUnderline(), { flush: 'post' })
onMounted(() => active.value && continueUnderline())

// Check if a tab is active based on current route
const isActiveTab = (path: string) => {
  return route.path === path
}
</script>

<template>
  <div class="tab-nav-shell page-shell space-y-5">
    <!-- Keep the navigation separate from the page's heading and actions. -->
    <div
      class="tab-nav-bar border-b border-gray-200 dark:border-gray-700"
      :class="
        sidebarNavigation
          ? 'sidebar-section-tabs [.dashboard-shell:not(.horizontal-shell)_&]:hidden'
          : ''
      "
    >
      <nav
        ref="nav"
        class="tab-navigation -mb-px flex gap-4 overflow-x-auto"
      >
        <span
          ref="indicator"
          class="nav-active-indicator tab-active-indicator"
          aria-hidden="true"
        />
        <RouterLink
          v-for="tab in tabs"
          :key="tab.path"
          :to="tab.path"
          :aria-current="isActiveTab(tab.path) ? 'page' : undefined"
          :class="[
            'shrink-0 whitespace-nowrap py-1 px-0.5 border-b-2 border-transparent font-medium text-sm transition-colors',
            isActiveTab(tab.path)
              ? 'text-primary-600 dark:text-primary-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-300',
          ]"
        >
          {{ tab.label }}
        </RouterLink>
      </nav>
    </div>

    <!-- Router view for rendering child components -->
    <RouterView v-slot="{ Component, route: childRoute }">
      <PageTransition :view-key="childRoute.path"><component :is="Component" /></PageTransition>
    </RouterView>
  </div>
</template>
