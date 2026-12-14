<script setup lang="ts">
defineProps<{
  editorTheme: string
  isSplit: boolean
  isFullscreen: boolean
  loading: boolean
  validating: boolean
  restarting: boolean
  saving: boolean
  hasChanges: boolean
  configContent: string
}>()
const emit = defineEmits<{
  toggleTheme: []
  toggleSplit: []
  toggleFullscreen: []
  formatDocument: []
  validateConfig: []
  restartService: []
  openVersions: []
  resetChanges: []
  saveConfig: []
  anchor: [element: HTMLButtonElement | null]
}>()
</script>

<template>
  <!-- Header -->
  <div class="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 sm:mb-4 sm:gap-3">
    <h2 class="hidden text-2xl font-semibold text-text-primary sm:block">
      {{ $t('config.title') }}
    </h2>
    <div class="flex w-full flex-wrap items-center gap-1 sm:w-auto sm:gap-2">
      <RouterLink
        to="/dashboard/config/compatibility"
        class="rounded-control px-2 py-2 text-sm font-medium text-primary hover:bg-bg-tertiary"
      >
        {{ $t('compatibility.title') }}
      </RouterLink>
      <!-- Theme Toggle -->
      <button
        @click="emit('toggleTheme')"
        class="p-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-control transition-colors"
        :aria-label="$t('config.toggleTheme')"
        :title="$t('config.toggleTheme')"
      >
        <svg
          v-if="editorTheme === 'vs-dark'"
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
          />
        </svg>
        <svg
          v-else
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
          />
        </svg>
      </button>

      <!-- Split View Toggle -->
      <button
        @click="emit('toggleSplit')"
        :aria-pressed="isSplit"
        class="hidden p-2 rounded-control transition-colors sm:inline-flex"
        :class="
          isSplit
            ? 'text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/30'
            : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
        "
        :aria-label="isSplit ? $t('config.splitOn') : $t('config.splitOff')"
        :title="isSplit ? $t('config.splitOn') : $t('config.splitOff')"
      >
        <svg
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM12 4v16"
          />
        </svg>
      </button>

      <!-- Fullscreen Toggle -->
      <button
        @click="emit('toggleFullscreen')"
        :aria-pressed="isFullscreen"
        class="p-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-control transition-colors"
        :aria-label="isFullscreen ? $t('config.exitFullscreen') : $t('config.enterFullscreen')"
        :title="isFullscreen ? $t('config.exitFullscreen') : $t('config.enterFullscreen')"
      >
        <svg
          v-if="!isFullscreen"
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
          />
        </svg>
        <svg
          v-else
          class="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M9 9V4m0 0H4m5 0l-5 5m11-5h5m0 0v5m0-5l-5 5m-5 6v5m0 0h5m-5 0l5-5m5 5v-5m0 5h-5m5 0l-5-5"
          />
        </svg>
      </button>

      <!-- Actions -->
      <button
        @click="emit('formatDocument')"
        :disabled="loading"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-control hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
      >
        {{ $t('config.format') }}
      </button>

      <button
        @click="emit('validateConfig')"
        :disabled="loading || validating || !configContent"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-control hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
      >
        <span v-if="validating">{{ $t('config.validating') }}</span>
        <span v-else>{{ $t('config.validate') }}</span>
      </button>

      <button
        @click="emit('restartService')"
        :disabled="restarting"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-300 dark:border-emerald-700 rounded-control hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors disabled:opacity-50"
        :title="$t('config.restartTitle')"
      >
        <span v-if="restarting">{{ $t('config.restarting') }}</span>
        <span v-else>{{ $t('config.restart') }}</span>
      </button>

      <button
        @click="emit('openVersions')"
        :disabled="loading"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 rounded-control hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors disabled:opacity-50"
        :title="$t('config.versionsTitle')"
      >
        {{ $t('config.versions') }}
      </button>

      <button
        @click="emit('resetChanges')"
        :disabled="loading || saving || !hasChanges"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-control hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
      >
        {{ $t('config.reset') }}
      </button>

      <button
        :ref="(element) => emit('anchor', element as HTMLButtonElement | null)"
        @click="emit('saveConfig')"
        :disabled="loading || saving || !hasChanges"
        class="px-2 sm:px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors disabled:opacity-50 flex items-center gap-2"
      >
        <span v-if="saving">{{ $t('config.saving') }}</span>
        <span v-else>{{ $t('config.save') }}</span>
        <span
          v-if="!saving && hasChanges"
          class="hidden text-xs opacity-75 sm:inline"
        >
          (Ctrl+S)
        </span>
      </button>
    </div>
  </div>
</template>
