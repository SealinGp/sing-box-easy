<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { useEndpointEditor } from './useEndpointEditor'
const EndpointEditor = defineAsyncComponent(
  () => import('../../features/endpoints/EndpointEditor.vue'),
)
const { editor, closeEditor } = useEndpointEditor()
import { createSubscriptionJobs, jobsKey } from '../../features/subscriptions/subscriptionJobs'
import { activation, restartKey } from '../../shared/config/activation'
import { serviceControlService } from '../../features/service/client'
import { provide, watch, computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { GlobeAltIcon, MapIcon, BeakerIcon, UserCircleIcon } from '@heroicons/vue/24/outline'
import Sidebar from './Sidebar.vue'
import MobileNavigation from './MobileNavigation.vue'
import { usePhoneLayout } from '../../shared/ui/usePhoneLayout'
import '../../style/mobile-dashboard.css'
import Topbar from './Topbar.vue'
import NavigationSearch from './NavigationSearch.vue'
import Workspace from './Workspace.vue'
import { coreProfile } from '../../shared/config/coreProfile'
import { useDeployment } from '../useDeployment'
import { createMenu, type MenuItem } from '../navigation/menu'
import '../../style/navigation.css'

import { useInstance } from '../../features/instance/store'
const device = useInstance()
watch(
  () => activation.current.value?.saved,
  () => void device.load(),
  { immediate: true },
)
onBeforeUnmount(device.reset)
const jobs = createSubscriptionJobs()
provide(jobsKey, jobs)
onBeforeUnmount(jobs.dispose)
watch(jobs.finished, () => void activation.refresh(true))
provide(restartKey, () => serviceControlService.restartService())
const { t } = useI18n()
const { prefersTopbar, authEnabled } = useDeployment()
// Share the dev-only lab entry across sidebar, mobile navigation and search.
const menuItems = computed(() =>
  createMenu(t, coreProfile.findings.value.length).map((group) =>
    import.meta.env.DEV && group.id === 'system'
      ? {
          ...group,
          items: [...group.items, { name: t('nav.lab'), path: '/dashboard/lab', icon: BeakerIcon }],
        }
      : group,
  ),
)
const searchGroups = computed(() => {
  const deep = (parent: string, keys: string[], paths: string[], icon: MenuItem['icon']) =>
    keys.map((key, index) => ({
      name: t(parent) + ' · ' + t(key),
      path: '/dashboard/' + paths[index],
      icon,
    }))
  return [
    ...menuItems.value,
    {
      id: 'pages',
      name: t('nav.pages'),
      items: [
        ...deep(
          'nav.dns',
          ['dns.tabs.servers', 'dns.tabs.rules', 'dns.tabs.settings', 'dns.tabs.diagnostics'],
          ['dns/servers', 'dns/rules', 'dns/settings', 'dns/diagnostics'],
          GlobeAltIcon,
        ),
        ...deep(
          'nav.route',
          [
            'route.tabs.rules',
            'route.tabs.ruleSets',
            'route.tabs.finalPolicy',
            'route.tabs.diagnostics',
          ],
          ['route/rules', 'route/rule-sets', 'route/final-policy', 'route/diagnostics'],
          MapIcon,
        ),
        ...deep(
          'nav.experimental',
          [
            'experimental.tabs.cacheFile',
            'experimental.tabs.clashApi',
            'experimental.tabs.v2rayApi',
          ],
          ['experimental/cache-file', 'experimental/clash-api', 'experimental/v2ray-api'],
          BeakerIcon,
        ),
        ...(authEnabled.value
          ? [{ name: t('nav.profile'), path: '/dashboard/profile', icon: UserCircleIcon }]
          : []),
      ],
    },
  ]
})
const phone = usePhoneLayout()
const searchOpen = ref(false)
const media = window.matchMedia('(max-width: 1023px)')
const narrow = ref(media.matches)
const useTopbar = computed(() => prefersTopbar.value || narrow.value)
function resize() {
  narrow.value = media.matches
}
function shortcut(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.altKey) {
    // Keep editor shortcuts and existing dialogs local to their own workflow.
    if (
      !searchOpen.value &&
      (document.querySelector('[role="dialog"], dialog[open]') ||
        (event.target instanceof Element && event.target.closest('.monaco-editor')))
    )
      return
    event.preventDefault()
    searchOpen.value = !searchOpen.value
  }
}
let timer: ReturnType<typeof setInterval>
function checkDrift() {
  if (!document.hidden) {
    void activation.refresh()
    void device.load(!!device.graph)
  }
  if (!document.hidden && !coreProfile.loading.value) void coreProfile.refresh()
}
onMounted(() => {
  void activation.refresh()
  void coreProfile.ensure()
  timer = setInterval(checkDrift, 60000)
  document.addEventListener('visibilitychange', checkDrift)
  media.addEventListener('change', resize)
  window.addEventListener('keydown', shortcut)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', checkDrift)
  activation.reset()
  coreProfile.reset()
  media.removeEventListener('change', resize)
  window.removeEventListener('keydown', shortcut)
})
</script>

<template>
  <EndpointEditor
    v-if="editor"
    :suggestion="editor.suggestion"
    @close="closeEditor()"
    @saved="closeEditor"
  />
  <div
    class="liquid-app dashboard-shell"
    :class="{ 'horizontal-shell': useTopbar, 'mobile-dashboard': phone }"
  >
    <a
      href="#dashboard-content"
      class="nav-skip-link"
    >
      {{ $t('nav.skipContent') }}
    </a>
    <MobileNavigation
      v-if="phone"
      :menu-items="menuItems"
      @search="searchOpen = !searchOpen"
    />
    <Topbar
      v-else-if="useTopbar"
      :menu-items="menuItems"
      @search="searchOpen = !searchOpen"
    />
    <Sidebar
      v-else
      :menu-items="menuItems"
      @search="searchOpen = !searchOpen"
    />
    <main
      id="dashboard-content"
      tabindex="-1"
      class="dashboard-content"
    >
      <Workspace />
    </main>
    <NavigationSearch
      v-model="searchOpen"
      :groups="searchGroups"
    />
  </div>
</template>
