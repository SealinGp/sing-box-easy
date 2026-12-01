<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { userService } from '../services'
import { EyeIcon, EyeSlashIcon } from '@heroicons/vue/24/outline'
import Button from '../components/Button.vue'
import LanguageSwitcher from '../components/LanguageSwitcher.vue'

import { transitionDashboard } from '../utils/loginReveal'

let clickPoint: { x: number; y: number } | undefined
function captureOrigin(event: MouseEvent) {
  clickPoint = event.detail > 0 ? { x: event.clientX, y: event.clientY } : undefined
}

const props = defineProps<{ preview?: boolean }>()
const router = useRouter()
const { t } = useI18n()
const username = ref('')
const password = ref('')
const rememberMe = ref(false)
const error = ref('')
const loading = ref(false)
const showPassword = ref(false)
async function handleLogin(event: SubmitEvent) {
  const bounds = event.submitter?.getBoundingClientRect()
  const origin =
    clickPoint ??
    (bounds && { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 })
  clickPoint = undefined
  if (loading.value) return
  if (!username.value.trim() || !password.value) {
    error.value = t('workspace.login.required')
    return
  }
  if (props.preview) {
    error.value = t('workspace.login.preview')
    return
  }
  error.value = ''
  loading.value = true
  try {
    await userService.login(username.value.trim(), password.value, rememberMe.value)
    await transitionDashboard(
      origin,
      async () => {
        await router.push('/dashboard')
        await nextTick()
      },
      'enter',
    )
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('workspace.login.failed')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main
    class="login-page min-h-dvh grid grid-rows-[auto_1fr_auto] items-center gap-8 px-10 py-7 bg-bg-primary max-[600px]:p-5 max-[600px]:gap-6"
  >
    <header class="login-brand-row flex items-center justify-between gap-4">
      <a
        href="/"
        class="inline-flex items-center gap-3 font-semibold text-text-primary"
      >
        <img
          src="/logo.svg"
          alt=""
          width="36"
          height="36"
        />
        Sing Box Easy
      </a>
      <LanguageSwitcher variant="compact" />
    </header>
    <section
      class="login-card w-[min(100%,408px)] my-6 mx-auto p-8 border border-border rounded-2xl bg-bg-secondary shadow-[0_4px_24px_rgb(23_40_62/6%)] max-[600px]:p-6"
      aria-labelledby="login-title"
    >
      <img
        src="/logo.svg"
        alt=""
        width="48"
        height="48"
        class="mb-6"
      />
      <h1
        id="login-title"
        class="text-2xl font-semibold text-text-primary"
      >
        {{ t('workspace.login.title') }}
      </h1>
      <p class="mt-2 text-sm text-text-secondary">{{ t('workspace.login.description') }}</p>
      <form
        class="mt-7 space-y-5"
        @invalid.capture="clickPoint = undefined"
        @submit.prevent="handleLogin"
        :aria-busy="loading"
      >
        <div>
          <label
            for="login-username"
            class="mb-2 block text-sm font-medium text-text-primary"
          >
            {{ t('workspace.login.username') }}
          </label>
          <input
            id="login-username"
            v-model="username"
            name="username"
            autocomplete="username"
            autofocus
            required
            class="login-input w-full min-h-11 px-3 py-2.5 border border-[var(--control-border)] rounded-control bg-[var(--control-bg)] text-text-primary transition-[border-color,box-shadow] duration-140 focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary)_12%,transparent)] disabled:opacity-60 motion-reduce:transition-none"
            :disabled="loading"
          />
        </div>
        <div>
          <label
            for="login-password"
            class="mb-2 block text-sm font-medium text-text-primary"
          >
            {{ t('workspace.login.password') }}
          </label>
          <div class="relative">
            <input
              id="login-password"
              v-model="password"
              name="password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              required
              class="login-input w-full min-h-11 px-3 py-2.5 border border-[var(--control-border)] rounded-control bg-[var(--control-bg)] text-text-primary transition-[border-color,box-shadow] duration-140 focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-primary)_12%,transparent)] disabled:opacity-60 motion-reduce:transition-none login-password pr-12"
              :disabled="loading"
            />
            <button
              type="button"
              class="absolute inset-y-0 right-2 my-auto flex h-8 w-8 items-center justify-center rounded-control text-text-secondary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary"
              :aria-label="
                t(showPassword ? 'workspace.login.hidePassword' : 'workspace.login.showPassword')
              "
              :aria-pressed="showPassword"
              @click="showPassword = !showPassword"
            >
              <EyeSlashIcon
                v-if="showPassword"
                class="h-4 w-4"
              />
              <EyeIcon
                v-else
                class="h-4 w-4"
              />
            </button>
          </div>
        </div>
        <label
          class="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-text-primary"
        >
          <input
            v-model="rememberMe"
            type="checkbox"
            name="remember_me"
            class="size-4 accent-primary focus-visible:outline-primary"
            :disabled="loading"
          />
          {{ t('workspace.login.rememberMe') }}
        </label>
        <p
          v-if="error"
          :role="preview ? 'status' : 'alert'"
          class="rounded-control border px-3 py-2 text-sm"
          :class="
            preview
              ? 'border-border bg-bg-tertiary text-text-secondary'
              : 'border-danger/25 bg-danger/5 text-danger dark:text-red-300'
          "
        >
          {{ error }}
        </p>
        <Button
          type="submit"
          @click="captureOrigin"
          full-width
          :loading="loading"
          class="min-h-11"
        >
          {{ t('workspace.login.submit') }}
        </Button>
      </form>
      <p class="mt-6 border-t border-border pt-5 text-xs leading-relaxed text-text-secondary">
        {{ t('workspace.login.help') }}
      </p>
    </section>
    <p class="login-footer text-center text-xs text-text-secondary">
      <RouterLink
        v-if="preview"
        to="/lab"
        class="hover:underline"
      >
        {{ t('workspace.login.backToLab') }}
      </RouterLink>
      <span v-else>sing-box-easy · Network workspace</span>
    </p>
  </main>
</template>
