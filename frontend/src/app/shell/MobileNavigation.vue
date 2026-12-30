<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  ChevronRightIcon,
  EllipsisHorizontalCircleIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import { isMenuActive, type MenuGroup } from '../navigation/menu'
import { useNavChrome } from './useNavChrome'
import { useDeployment } from '../useDeployment'
import { workspaceLabel } from '../navigation/workspaceLabels'
import { useConfirm } from '../../shared/ui/useConfirm'
import LanguageSwitcher from './LanguageSwitcher.vue'

const props = defineProps<{ menuItems: MenuGroup[] }>()
defineEmits<{ search: [] }>()
const { t } = useI18n()
const route = useRoute()
const dialog = ref<HTMLDialogElement>()
const open = ref(false)
const primary = computed(() => props.menuItems.find((group) => group.id === 'monitor')?.items ?? [])
const secondary = computed(() => props.menuItems.filter((group) => group.id !== 'monitor'))
const { serviceLabel, serviceDotClass, handleLogout } = useNavChrome()
const { authEnabled } = useDeployment()
const { confirm } = useConfirm()
const isPrimary = computed(() => primary.value.some((item) => item.path === route.path))
const names = ['nav.overview', 'nav.mobileProxies', 'nav.liveConnections', 'nav.logs']
const heading = computed(() => {
  const index = primary.value.findIndex((item) => item.path === route.path)
  return index === -1 ? workspaceLabel(route.path, t) : t(names[index]!)
})
async function signOut() {
  closeMore()
  await nextTick()
  if (await confirm({ message: t('nav.confirmSignOut'), confirmLabel: t('nav.signOut') }))
    await handleLogout()
}
function showMore() {
  dialog.value?.showModal()
  open.value = true
}
function closeMore() {
  dialog.value?.close()
}
watch(() => route.path, closeMore)
</script>

<template>
  <header
    class="order-first flex min-w-0 shrink-0 items-center gap-2 bg-bg-primary px-4 pt-[env(safe-area-inset-top)]"
  >
    <img
      src="/logo.svg"
      alt=""
      class="size-7 shrink-0"
    />
    <p class="min-w-0 flex-1 truncate py-3 text-[22px] font-bold tracking-tight">
      {{ heading }}
    </p>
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
    <button
      type="button"
      class="-mr-2 grid size-11 shrink-0 place-items-center rounded-xl text-primary focus-visible:outline-2"
      :title="t('nav.search')"
      :aria-label="t('nav.search')"
      @click="$emit('search')"
    >
      <MagnifyingGlassIcon class="size-5" />
    </button>
  </header>
  <nav
    class="order-last grid shrink-0 grid-cols-5 border-t border-border bg-bg-secondary px-1 pt-1 pb-[max(5px,env(safe-area-inset-bottom))]"
    :aria-label="t('nav.navigation')"
  >
    <RouterLink
      v-for="(item, index) in primary"
      :key="item.path"
      :to="item.path"
      class="flex min-h-14 min-w-0 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 text-center text-xs text-text-secondary focus-visible:outline-2 aria-[current=page]:font-bold aria-[current=page]:text-primary"
    >
      <span
        class="grid h-7 w-12 place-items-center rounded-full"
        :class="{ 'bg-primary/12': item.path === route.path }"
      >
        <component
          :is="item.icon"
          class="size-5"
        />
      </span>
      <span class="max-w-full truncate">{{ t(names[index] ?? '') }}</span>
    </RouterLink>
    <button
      type="button"
      class="flex min-h-14 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg text-xs focus-visible:outline-2"
      :class="isPrimary ? 'text-text-secondary' : 'font-bold text-primary'"
      aria-haspopup="dialog"
      aria-controls="mobile-dashboard-menu"
      :aria-expanded="open"
      @click="showMore"
    >
      <span
        class="grid h-7 w-12 place-items-center rounded-full"
        :class="{ 'bg-primary/12': !isPrimary }"
      >
        <EllipsisHorizontalCircleIcon class="size-5" />
      </span>
      {{ t('nav.more') }}
    </button>
  </nav>
  <dialog
    id="mobile-dashboard-menu"
    ref="dialog"
    :aria-label="t('nav.more')"
    class="fixed inset-x-0 bottom-0 m-0 mt-auto max-h-[85dvh] w-full max-w-none overscroll-contain rounded-t-3xl bg-bg-secondary px-4 pb-[max(16px,env(safe-area-inset-bottom))] text-text-primary backdrop:bg-black/40"
    @close="open = false"
  >
    <div class="sticky top-0 z-10 flex min-h-14 items-center justify-between bg-bg-secondary">
      <h2 class="text-xl font-semibold">{{ t('nav.more') }}</h2>
      <button
        type="button"
        class="grid size-11 place-items-center rounded-lg focus-visible:outline-2"
        :title="t('nav.close')"
        :aria-label="t('nav.close')"
        @click="closeMore"
      >
        <XMarkIcon class="size-6" />
      </button>
    </div>
    <section
      v-for="group in secondary"
      :key="group.id"
      class="mb-4"
    >
      <h3 class="mb-1 px-2 text-sm font-medium text-text-secondary">{{ group.name }}</h3>
      <div class="divide-y divide-border-light rounded-2xl bg-bg-primary px-3">
        <RouterLink
          v-for="item in group.items"
          :key="item.path"
          :to="item.path"
          class="flex min-h-12 items-center gap-3 text-base font-medium focus-visible:outline-2"
          :aria-current="isMenuActive(item.path, route.path) ? 'page' : undefined"
          @click="closeMore"
        >
          <component
            :is="item.icon"
            class="size-5 shrink-0 text-primary"
          />
          <span class="flex-1">{{ item.name }}</span>
          <ChevronRightIcon class="size-4 shrink-0 text-text-secondary" />
        </RouterLink>
      </div>
    </section>
    <div class="flex flex-wrap items-center gap-3 border-t border-border pt-2 [&_button]:min-h-11">
      <LanguageSwitcher />
      <template v-if="authEnabled">
        <RouterLink
          class="flex min-h-11 items-center text-primary"
          to="/dashboard/profile"
          @click="closeMore"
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
  </dialog>
</template>
