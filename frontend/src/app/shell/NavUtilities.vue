<script setup lang="ts">
import { useDeployment } from '../useDeployment'
import { useNavChrome } from './useNavChrome'
import PopConfirm from '../../shared/ui/PopConfirm.vue'
import LanguageSwitcher from './LanguageSwitcher.vue'
import { ArrowLeftOnRectangleIcon, ArrowDownTrayIcon } from '@heroicons/vue/24/outline'
import { defineAsyncComponent, ref } from 'vue'
import { Dialog } from '../../shared/ui/volt'
const AppUpdateCard = defineAsyncComponent(() => import('../../features/updates/AppUpdateCard.vue'))
const GitHubAuthCard = defineAsyncComponent(
  () => import('../../features/account/GitHubAuthCard.vue'),
)
const updatesOpen = ref(false)
defineProps<{ compact?: boolean; hideVersion?: boolean }>()
const { authEnabled } = useDeployment()
const {
  version,
  latestVersion,
  updateOffered,
  username,
  userInitial,
  serviceDotClass,
  serviceLabel,
  handleLogout,
} = useNavChrome()
</script>

<template>
  <div
    class="nav-utilities"
    :class="{ compact }"
  >
    <router-link
      to="/dashboard/overview"
      class="nav-health"
      :aria-label="'sing-box: ' + serviceLabel"
      :title="$t('nav.serviceStatusHint')"
    >
      <span
        class="h-2 w-2 rounded-full shrink-0"
        :class="serviceDotClass"
      />
      <span class="health-engine">sing-box</span>
      <span class="health-label">{{ serviceLabel }}</span>
    </router-link>
    <div class="nav-utility-row">
      <button
        v-if="!hideVersion"
        type="button"
        class="nav-version min-h-8 cursor-pointer focus-visible:outline-2"
        :class="{ update: updateOffered }"
        aria-haspopup="dialog"
        :aria-label="
          updateOffered
            ? $t('settings.update.updateTo', { version: latestVersion })
            : $t('settings.update.title')
        "
        :title="
          updateOffered
            ? $t('settings.update.updateTo', { version: latestVersion })
            : $t('settings.update.title')
        "
        @click="updatesOpen = true"
      >
        {{ version }}
        <template v-if="updateOffered">
          → {{ latestVersion }}
          <ArrowDownTrayIcon class="size-3" />
        </template>
      </button>
      <Dialog
        v-if="updatesOpen"
        v-model:visible="updatesOpen"
        modal
        :header="$t('settings.update.title')"
        class="w-[calc(100vw-2rem)] max-w-xl"
      >
        <AppUpdateCard
          :git-hub-auth-dialog="GitHubAuthCard"
          embedded
        />
      </Dialog>
      <LanguageSwitcher variant="compact" />
      <template v-if="authEnabled">
        <router-link
          to="/dashboard/profile"
          class="nav-avatar"
          :aria-label="username"
          :title="username"
        >
          {{ userInitial }}
        </router-link>
        <PopConfirm
          compact
          tone="primary"
          trigger-class="nav-icon-button"
          :trigger-label="$t('nav.signOut')"
          :message="$t('nav.confirmSignOut')"
          :confirm-label="$t('nav.signOut')"
          @confirm="handleLogout"
        >
          <ArrowLeftOnRectangleIcon class="h-4 w-4" />
        </PopConfirm>
      </template>
    </div>
  </div>
</template>
