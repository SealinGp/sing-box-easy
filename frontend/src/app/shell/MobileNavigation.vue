<script setup lang="ts">
import InstanceBadge from '../../features/instance/Badge.vue'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { CheckIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { isMenuActive, type MenuGroup } from '../navigation/menu'
import { useMobileMenu } from './useMobileMenu'
import { useInterfaceMotion } from '../../shared/ui/useInterfaceMotion'
import { useNavChrome } from './useNavChrome'
import { useDeployment } from '../useDeployment'
import { workspaceLabel } from '../navigation/workspaceLabels'
import { useConfirm } from '../../shared/ui/useConfirm'
import MobileDock from './MobileDock.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'

const props = defineProps<{ menuItems: MenuGroup[] }>()
defineEmits<{ search: [] }>()
const { t } = useI18n()
const route = useRoute()
const { dialog, open, showMore, closeMore, onClosed } = useMobileMenu()
const motion = useInterfaceMotion()
const settingsPath = '/dashboard/settings'
const settings = computed(() =>
  props.menuItems.flatMap((group) => group.items).find((item) => item.path === settingsPath),
)
const floatingButton =
  'mobile-glass inline-flex h-13 items-center justify-center gap-2 text-base font-semibold text-text-primary focus-visible:outline-2 focus-visible:outline-primary motion-safe:transition-transform motion-safe:active:scale-95'
const primary = computed(() => {
  const all = props.menuItems.flatMap((group) => group.items)
  return ['overview', 'proxies', 'connections', 'logs'].flatMap((path) =>
    all.filter((item) => item.path === '/dashboard/' + path),
  )
})
const secondary = computed(() =>
  props.menuItems
    .filter((group) => group.id !== 'monitor')
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.path !== settingsPath),
    })),
)
const { serviceLabel, serviceDotClass, handleLogout } = useNavChrome()
const { authEnabled } = useDeployment()
const { confirm } = useConfirm()
const heading = computed(
  () =>
    primary.value.find((item) => item.path === route.path)?.name ?? workspaceLabel(route.path, t),
)
async function signOut() {
  await closeMore()
  if (await confirm({ message: t('nav.confirmSignOut'), confirmLabel: t('nav.signOut') }))
    await handleLogout()
}
// Let lazy routes mount under the menu before fading it out. Selecting the
// current destination won't change the route, so dismiss it directly.
function closeIfCurrent(path: string) {
  if (path === route.path) void closeMore()
}
watch(
  () => route.fullPath,
  (_, __, onCleanup) => {
    if (!open.value) return
    // Give Safari one paint to commit the new pane under the opaque menu.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => void closeMore())
    })
    onCleanup(() => cancelAnimationFrame(frame))
  },
  { flush: 'post' },
)
</script>

<template>
  <header
    class="order-first flex min-w-0 shrink-0 items-center gap-2 bg-bg-primary px-3 pt-[env(safe-area-inset-top)]"
  >
    <img
      src="/logo.svg"
      alt=""
      class="size-6 shrink-0"
    />
    <div class="min-w-0 flex-1 py-1">
      <p class="truncate text-base font-semibold tracking-tight">{{ heading }}</p>
      <RouterLink to="/dashboard/overview"><InstanceBadge inline /></RouterLink>
    </div>
    <span
      v-if="route.path === '/dashboard/overview'"
      class="flex shrink-0 items-center gap-1.5 text-sm text-text-secondary"
    >
      <span
        class="size-2 rounded-full"
        :class="serviceDotClass"
      />
      {{ serviceLabel }}
    </span>
  </header>
  <MobileDock
    :items="primary"
    :open="open"
    @search="$emit('search')"
    @more="showMore"
  />
  <dialog
    id="mobile-dashboard-menu"
    ref="dialog"
    :aria-label="t('nav.more')"
    class="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-bg-primary p-0 text-text-primary backdrop:bg-transparent"
    :class="[
      open
        ? 'opacity-100 duration-[var(--motion-panel)] ease-[var(--motion-enter)]'
        : 'opacity-0 duration-[var(--motion-feedback)] ease-[var(--motion-continuous)]',
      motion ? 'motion-safe:transition-opacity' : 'transition-none',
    ]"
    @cancel.prevent="closeMore"
    @close="onClosed"
  >
    <div
      tabindex="-1"
      autofocus
      class="h-full overflow-y-auto outline-none overscroll-contain scroll-pb-24 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]"
      :class="[
        { 'translate-y-3 pointer-events-none': !open },
        motion && 'motion-safe:transition-transform duration-[inherit] ease-[inherit]',
      ]"
    >
      <section
        v-for="group in secondary"
        :key="group.id"
        class="mb-3"
      >
        <h3 class="mb-1 px-3 text-sm font-semibold text-text-secondary">{{ group.name }}</h3>
        <RouterLink
          v-for="item in group.items"
          :key="item.path"
          :to="item.path"
          class="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium active:bg-text-primary/10 focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:bg-text-primary/10 aria-[current=page]:font-semibold"
          :aria-current="isMenuActive(item.path, route.path) ? 'page' : undefined"
          @click="closeIfCurrent(item.path)"
        >
          <component
            :is="item.icon"
            class="size-5 shrink-0"
          />
          <span class="flex-1">{{ item.name }}</span>
          <CheckIcon
            v-if="isMenuActive(item.path, route.path)"
            class="size-5 shrink-0 text-primary"
          />
          <ChevronRightIcon
            v-else
            class="size-4 shrink-0 text-text-secondary"
          />
        </RouterLink>
      </section>
      <div
        class="flex flex-wrap items-center gap-3 border-t border-border px-2 pt-2 [&_button]:min-h-11"
      >
        <LanguageSwitcher />
        <template v-if="authEnabled">
          <RouterLink
            class="flex min-h-11 items-center text-primary"
            to="/dashboard/profile"
            @click="closeIfCurrent('/dashboard/profile')"
          >
            {{ t('nav.profile') }}
          </RouterLink>
          <button
            class="ml-auto text-primary"
            type="button"
            @click="signOut"
          >
            {{ t('nav.signOut') }}
          </button>
        </template>
      </div>
    </div>
    <div
      class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-linear-to-t from-bg-primary/90 via-bg-primary/40 to-transparent pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]"
      :class="[
        { 'translate-y-1 scale-90': !open },
        motion && 'motion-safe:transition-transform duration-[inherit] ease-[inherit]',
      ]"
    >
      <RouterLink
        v-if="settings"
        :to="settings.path"
        class="px-5"
        :class="[floatingButton, { 'pointer-events-auto': open }]"
        @click="closeIfCurrent(settings.path)"
      >
        <component
          :is="settings.icon"
          class="size-5"
        />
        {{ settings.name }}
      </RouterLink>
      <button
        type="button"
        class="w-13"
        :class="[floatingButton, { 'pointer-events-auto': open }]"
        :title="t('nav.close')"
        :aria-label="t('nav.close')"
        @click="closeMore"
      >
        <XMarkIcon
          class="size-6"
          :class="[
            { '-rotate-45': !open },
            motion &&
              'motion-safe:transition-transform duration-[var(--motion-panel)] ease-[var(--motion-enter)]',
          ]"
        />
      </button>
    </div>
  </dialog>
</template>
