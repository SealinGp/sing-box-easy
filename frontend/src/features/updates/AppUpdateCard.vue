<script setup lang="ts">
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowUpCircleIcon,
  ChevronDownIcon,
  QuestionMarkCircleIcon,
  InformationCircleIcon,
} from '@heroicons/vue/24/outline'
import PopConfirm from '../../shared/ui/PopConfirm.vue'
import type { Component } from 'vue'
import { Select } from '../../shared/ui/volt'
import { FILTER_THRESHOLD } from '../../shared/ui/selectFilter'
withDefaults(defineProps<{ embedded?: boolean; gitHubAuthDialog: Component }>(), {
  embedded: false,
})
import { useAppUpdatePanel } from './internal/useAppUpdatePanel'
const {
  status,
  releases,
  task,
  phase,
  errorMessage,
  checking,
  loadingReleases,
  busy,
  progress,
  hasUpdate,
  currentVersion,
  latestVersion,
  selfUpdate,
  isPackageManaged,
  canInstallPackage,
  plan,
  installPackage,
  reset,
  copied,
  copyCommand,
  formatSize,
  selectedTag,
  showNotes,
  showGitHubAuth,
  githubTrigger,
  needsAuthorization,
  githubHelp,
  checkAgain,
  targetVersion,
  selectedNotes,
  canUpdate,
  progressLabel,
  latestOptionLabel,
  releaseOptions,
  runUpdate,
  runPrepare,
  runPackageUpdate,
  lastFailedInstall,
} = useAppUpdatePanel()
</script>

<template>
  <div :class="embedded ? '' : 'bg-white dark:bg-gray-800 rounded-surface shadow p-4'">
    <div class="flex items-start justify-between gap-3 mb-1">
      <h3
        :class="
          embedded
            ? 'text-sm font-semibold text-gray-900 dark:text-gray-100'
            : 'text-lg font-semibold text-gray-900 dark:text-gray-100'
        "
      >
        {{ $t('settings.update.title') }}
      </h3>
      <button
        @click="checkAgain"
        :disabled="checking || busy"
        class="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-control text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <ArrowPathIcon
          class="h-3.5 w-3.5"
          :class="{ 'animate-spin': checking }"
        />
        <span>
          {{ checking ? $t('settings.update.checking') : $t('settings.update.checkAgain') }}
        </span>
      </button>
    </div>
    <p class="text-sm text-gray-500 dark:text-gray-400 mb-4">{{ $t('settings.update.desc') }}</p>

    <!-- Version summary: current -> latest [Update] -->
    <div class="flex flex-wrap items-center gap-3 mb-3">
      <!-- The About card states the running version right above this panel,
           so repeating it there would just be noise. -->
      <div
        v-if="!embedded"
        class="flex items-center gap-2"
      >
        <span class="text-xs text-gray-500 dark:text-gray-400">
          {{ $t('settings.update.currentVersion') }}
        </span>
        <span class="font-mono text-sm font-semibold text-gray-900 dark:text-gray-100">
          {{ currentVersion || '—' }}
        </span>
      </div>

      <template v-if="latestVersion && latestVersion !== currentVersion">
        <span
          v-if="!embedded"
          class="text-gray-400 dark:text-gray-500"
        >
          &rarr;
        </span>
        <div class="flex items-center gap-2">
          <span class="text-xs text-gray-500 dark:text-gray-400">
            {{ $t('settings.update.latestVersion') }}
          </span>
          <span
            class="font-mono text-sm font-semibold"
            :class="
              hasUpdate
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-gray-900 dark:text-gray-100'
            "
          >
            {{ latestVersion }}
          </span>
        </div>
      </template>

      <!--
        opkg owns the files on an ipk install, and its prerm stops this very
        service. Where the host allows it the panel installs the package
        through a helper that outlives it; "download only" stays beside it for
        an operator who would rather run opkg by hand. Elsewhere only the
        prepare-and-copy path is offered.
      -->
      <div
        v-if="canUpdate && isPackageManaged && canInstallPackage"
        class="ml-auto flex items-center gap-2"
      >
        <button
          @click="runPrepare"
          :title="$t('settings.update.opkg.downloadOnlyHint')"
          class="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600 rounded-control hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
        >
          <ArrowDownTrayIcon class="h-4 w-4" />
          <span>{{ $t('settings.update.opkg.downloadOnly') }}</span>
        </button>
        <PopConfirm
          :key="targetVersion"
          :message="$t('settings.update.opkg.confirmInstall', { version: targetVersion })"
          :confirm-label="$t('settings.update.update')"
          tone="primary"
          trigger-class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors cursor-pointer"
          @confirm="runPackageUpdate"
        >
          <ArrowUpCircleIcon class="h-4 w-4" />
          <span>{{ $t('settings.update.updateTo', { version: targetVersion }) }}</span>
        </PopConfirm>
      </div>
      <button
        v-else-if="canUpdate && isPackageManaged"
        @click="runPrepare"
        :disabled="!canUpdate"
        class="ml-auto flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        <ArrowDownTrayIcon class="h-4 w-4" />
        <span>
          {{
            targetVersion
              ? $t('settings.update.opkg.prepareTo', { version: targetVersion })
              : $t('settings.update.opkg.prepare')
          }}
        </span>
      </button>
      <PopConfirm
        v-else-if="canUpdate"
        :key="targetVersion"
        :message="$t('settings.update.confirmMessage', { version: targetVersion })"
        :confirm-label="$t('settings.update.update')"
        tone="primary"
        class="ml-auto"
        trigger-class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors cursor-pointer"
        @confirm="runUpdate"
      >
        <ArrowUpCircleIcon class="h-4 w-4" />
        <span>{{ $t('settings.update.updateTo', { version: targetVersion }) }}</span>
      </PopConfirm>
    </div>

    <!-- How an update works on this host. -->
    <p
      v-if="isPackageManaged"
      class="text-sm text-gray-500 dark:text-gray-400 mb-3"
    >
      {{
        $t(
          selfUpdate.method === 'apk'
            ? 'settings.update.opkg.apkManaged'
            : canInstallPackage
              ? 'settings.update.opkg.managedAuto'
              : 'settings.update.opkg.managed',
          { arch: selfUpdate.architecture || '?' },
        )
      }}
    </p>

    <!-- Status line -->
    <div
      v-if="needsAuthorization"
      class="mb-3 space-y-1 text-sm"
    >
      <p>{{ $t('settings.githubAuth.anonymousLimit') }}</p>
      <button
        ref="githubTrigger"
        class="font-medium text-primary-600 underline"
        aria-haspopup="dialog"
        @click="showGitHubAuth = true"
      >
        {{ $t('settings.githubAuth.connect') }}
      </button>
    </div>
    <p
      v-else-if="status?.check_error"
      class="text-sm text-amber-600 dark:text-amber-400 mb-3"
    >
      {{ $t('settings.update.checkFailed', { error: status.check_error }) }}
    </p>
    <p
      v-else-if="!status?.current_known"
      class="text-sm text-gray-500 dark:text-gray-400 mb-3"
    >
      {{ $t('settings.update.devBuild') }}
    </p>
    <p
      v-else-if="hasUpdate"
      class="text-sm text-emerald-600 dark:text-emerald-400 mb-3"
    >
      {{ $t('settings.update.updateAvailable') }}
    </p>
    <p
      v-else
      class="text-sm text-gray-500 dark:text-gray-400 mb-3"
    >
      {{ $t('settings.update.upToDate') }}
    </p>

    <!-- Version picker -->
    <div
      v-if="!busy"
      class="flex flex-wrap items-end gap-3"
    >
      <div class="w-full max-w-sm">
        <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          {{ $t('settings.update.chooseVersion') }}
        </label>
        <div class="flex items-center gap-2">
          <Select
            class="w-full min-w-0"
            v-model="selectedTag"
            :options="releaseOptions"
            optionLabel="label"
            optionValue="value"
            :filter="releaseOptions.length >= FILTER_THRESHOLD"
            :filterPlaceholder="$t('common.search')"
            :emptyFilterMessage="$t('common.noMatch')"
            :placeholder="latestOptionLabel"
            :disabled="loadingReleases"
          />
          <button
            v-if="!needsAuthorization"
            ref="githubTrigger"
            type="button"
            class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control transition-colors hover:bg-primary-500/10 focus-visible:outline-2 focus-visible:outline-primary-500"
            :class="
              releases.length
                ? 'text-gray-500 dark:text-gray-400'
                : 'text-amber-700 dark:text-amber-400'
            "
            :title="githubHelp"
            :aria-label="githubHelp"
            aria-haspopup="dialog"
            :aria-expanded="showGitHubAuth"
            @click="showGitHubAuth = true"
          >
            <InformationCircleIcon
              v-if="releases.length"
              class="h-5 w-5"
            />
            <QuestionMarkCircleIcon
              v-else
              class="h-5 w-5"
            />
          </button>
        </div>
      </div>

      <button
        v-if="selectedNotes"
        @click="showNotes = !showNotes"
        class="flex items-center gap-1 px-2 py-2 text-sm text-primary-600 dark:text-primary-400 hover:underline cursor-pointer"
      >
        <span>{{ $t('settings.update.releaseNotes') }}</span>
        <ChevronDownIcon
          class="h-4 w-4 transition-transform"
          :class="{ 'rotate-180': showNotes }"
        />
      </button>
    </div>

    <component
      :is="gitHubAuthDialog"
      v-if="showGitHubAuth"
      v-model="showGitHubAuth"
      @changed="checkAgain"
    />

    <!-- Release notes -->
    <pre
      v-if="showNotes && selectedNotes && !busy"
      class="mt-3 max-h-64 overflow-auto rounded-control bg-gray-50 dark:bg-gray-900 p-3 text-xs whitespace-pre-wrap text-gray-700 dark:text-gray-300"
      >{{ selectedNotes }}</pre
    >

    <!-- Progress -->
    <div
      v-if="busy"
      class="mt-2"
    >
      <div class="flex items-center justify-between mb-1.5">
        <span class="text-sm text-gray-700 dark:text-gray-300">{{ progressLabel }}</span>
        <span class="text-xs font-mono text-gray-500 dark:text-gray-400">{{ progress }}%</span>
      </div>
      <div
        data-update-progress
        class="h-2 w-full rounded-pill bg-gray-200 dark:bg-gray-700 overflow-hidden"
      >
        <div
          class="h-full rounded-pill bg-primary-600 transition-all duration-300"
          :style="{ width: `${progress}%` }"
        ></div>
      </div>
      <p
        v-if="task?.to_version"
        class="mt-1.5 text-xs text-gray-500 dark:text-gray-400 font-mono"
      >
        {{ task.from_version }} &rarr; {{ task.to_version }}
      </p>
    </div>

    <!--
      Prepared package: the file is on the router and verified. Everything from
      here is the operator's to run over SSH, so the commands are the payload.
    -->
    <div
      v-if="phase === 'prepared' && plan"
      class="mt-3 rounded-control border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3"
    >
      <p class="text-sm font-medium text-emerald-800 dark:text-emerald-300">
        {{ $t('settings.update.opkg.readyTitle', { version: plan.version }) }}
      </p>
      <p class="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
        {{ plan.architecture }} · {{ formatSize(plan.size_bytes) }} ·
        <span v-if="plan.verified">{{ $t('settings.update.opkg.verified') }}</span>
        <span
          v-else
          class="text-amber-700 dark:text-amber-400"
        >
          {{ $t('settings.update.opkg.unverified') }}
        </span>
      </p>

      <!-- Not offered for an unverified package: nobody reads the warning
           during an unattended install. -->
      <PopConfirm
        v-if="canInstallPackage && plan.verified"
        :message="$t('settings.update.opkg.confirmInstall', { version: plan.version })"
        :confirm-label="$t('settings.update.opkg.installNow')"
        tone="primary"
        class="mt-3"
        trigger-class="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-primary-600 rounded-control hover:bg-primary-700 transition-colors cursor-pointer"
        @confirm="installPackage"
      >
        <ArrowUpCircleIcon class="h-4 w-4" />
        <span>{{ $t('settings.update.opkg.installNow') }}</span>
      </PopConfirm>

      <p class="mt-3 text-xs font-medium text-gray-700 dark:text-gray-300">
        {{
          $t(
            canInstallPackage && plan.verified
              ? 'settings.update.opkg.orRunThis'
              : 'settings.update.opkg.runThis',
          )
        }}
      </p>
      <div class="mt-1 flex items-stretch gap-2">
        <code
          class="flex-1 min-w-0 overflow-x-auto rounded-control bg-gray-900 dark:bg-black px-3 py-2 text-xs text-gray-100 whitespace-pre"
        >
          {{ plan.command }}
        </code>
        <button
          @click="copyCommand(plan.command)"
          class="flex-shrink-0 px-2.5 rounded-control border border-gray-300 dark:border-gray-600 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
        >
          {{ copied === plan.command ? $t('settings.update.opkg.copied') : $t('common.copy') }}
        </button>
      </div>

      <!-- Only shown when a feed is actually known to carry the package. -->
      <template v-if="plan.feed_command">
        <p class="mt-3 text-xs font-medium text-gray-700 dark:text-gray-300">
          {{ $t('settings.update.opkg.orFromFeed') }}
        </p>
        <div class="mt-1 flex items-stretch gap-2">
          <code
            class="flex-1 min-w-0 overflow-x-auto rounded-control bg-gray-900 dark:bg-black px-3 py-2 text-xs text-gray-100 whitespace-pre"
          >
            {{ plan.feed_command }}
          </code>
          <button
            @click="copyCommand(plan.feed_command)"
            class="flex-shrink-0 px-2.5 rounded-control border border-gray-300 dark:border-gray-600 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
          >
            {{
              copied === plan.feed_command ? $t('settings.update.opkg.copied') : $t('common.copy')
            }}
          </button>
        </div>
      </template>

      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        {{ $t('settings.update.opkg.restartNote') }}
      </p>
    </div>

    <!-- An install that failed before this page was (re)loaded. -->
    <div
      v-if="lastFailedInstall"
      class="mt-3 rounded-control border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3"
    >
      <p class="text-sm font-medium text-amber-800 dark:text-amber-300">
        {{ $t('settings.update.opkg.lastFailedTitle', { version: lastFailedInstall.to_version }) }}
      </p>
      <p class="mt-1 text-xs text-amber-700 dark:text-amber-400">
        {{ $t('settings.update.opkg.lastFailedNote') }}
      </p>
      <pre
        v-if="lastFailedInstall.log_tail"
        class="mt-2 max-h-48 overflow-auto rounded-control bg-gray-900 dark:bg-black p-2 text-xs text-gray-100 whitespace-pre-wrap"
        >{{ lastFailedInstall.log_tail }}</pre
      >
    </div>

    <!-- Failure -->
    <div
      v-if="phase === 'failed'"
      class="mt-3 rounded-control border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3"
    >
      <p class="text-sm font-medium text-red-700 dark:text-red-300">
        {{ $t('settings.update.progress.failed') }}
      </p>
      <p class="mt-1 text-xs text-red-600 dark:text-red-400 break-words whitespace-pre-wrap">
        {{ errorMessage }}
      </p>
      <button
        @click="reset"
        class="mt-2 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 border border-red-300 dark:border-red-800 rounded-control hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors cursor-pointer"
      >
        {{ $t('settings.update.retry') }}
      </button>
    </div>
  </div>
</template>
