import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppUpdate } from './useAppUpdate'
import { apiErrorMessage } from '../utils/apiErrorMessage'
import { isDifferentRelease, needsGitHubSignIn } from '../utils/appRelease'
import { useNotify } from './useNotify'
import { writeTextToClipboard } from '../utils/clipboard'

export function useAppUpdatePanel() {
  /**
   * Application self-update panel.
   *
   * Renders "<current> -> <latest> [Update]" and drives the whole update flow:
   * pick a version, confirm, watch progress, then reload once the restarted
   * server answers again. All shared state lives in `useAppUpdate`, so the
   * sidebar badge stays in sync with whatever happens here.
   *
   * `embedded` drops the standalone card chrome so the panel can live inside the
   * Settings "About" card, which already states the running version — the
   * redundant "current version" chip is hidden in that mode.
   */

  const { t } = useI18n()
  const notify = useNotify()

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
    isOpkgManaged,
    canInstallPackage,
    plan,
    refreshStatus,
    loadReleases,
    startUpdate,
    preparePackage,
    installPackage,
    reset,
  } = useAppUpdate()

  /** Which shell command the operator copied most recently, for the tick mark. */
  const copied = ref('')

  const copyCommand = async (command: string) => {
    try {
      await writeTextToClipboard(command)
      copied.value = command
      setTimeout(() => {
        if (copied.value === command) copied.value = ''
      }, 2000)
    } catch {
      // Both the Clipboard API and the LAN-HTTP fallback failed. The command
      // remains selectable, so tell the operator how to recover.
      notify.error(t('settings.update.opkg.copyFailed'))
    }
  }

  const formatSize = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

  /** Empty string means "latest release". */
  const selectedTag = ref('')
  const showNotes = ref(false)
  const showGitHubAuth = ref(false)
  const listError = ref('')
  const needsAuthorization = computed(
    () => needsGitHubSignIn(status.value?.check_error) || needsGitHubSignIn(listError.value),
  )
  const githubTrigger = ref<HTMLButtonElement>()
  watch(showGitHubAuth, async (visible) => {
    if (!visible) {
      await nextTick()
      githubTrigger.value?.focus()
    }
  })
  const githubHelp = computed(() =>
    t(
      releases.value.length
        ? 'settings.githubAuth.manageHint'
        : 'settings.githubAuth.missingReleasesHint',
    ),
  )

  onMounted(async () => {
    const result = await refreshStatus(false)
    if (!result) {
      notify.error(t('settings.update.toast.loadFailed'))
      return
    }
    if (!needsGitHubSignIn(result.check_error)) await fetchReleases(false)
  })

  const fetchReleases = async (force: boolean) => {
    listError.value = ''
    try {
      await loadReleases(force)
    } catch (err) {
      // Non-fatal: the "update to latest" path still works without the picker.
      listError.value = apiErrorMessage(err, t('settings.update.toast.releasesFailed'))
      if (!needsGitHubSignIn(listError.value))
        notify.apiError(err, t('settings.update.toast.releasesFailed'))
    }
  }

  const checkAgain = async () => {
    const result = await refreshStatus(true)
    if (!result) {
      notify.error(t('settings.update.toast.loadFailed'))
      return
    }
    if (!needsGitHubSignIn(result.check_error)) await fetchReleases(true)
  }

  /** The tag that will actually be installed — the explicit pick, or latest. */
  const targetVersion = computed(() => selectedTag.value || latestVersion.value)

  /** Notes for whatever version is currently selected. */
  const selectedNotes = computed(() => {
    if (!selectedTag.value) return status.value?.latest_notes ?? ''
    return releases.value.find((r) => r.tag === selectedTag.value)?.notes ?? ''
  })

  /** A selected older release is still allowed; reinstalling the current one is not. */
  const canUpdate = computed(
    () =>
      !busy.value &&
      isDifferentRelease(currentVersion.value, targetVersion.value) &&
      !releases.value.some((release) => release.tag === targetVersion.value && release.is_current),
  )

  const progressLabel = computed(() => {
    switch (phase.value) {
      case 'updating':
        return task.value?.message || t('settings.update.progress.updating')
      case 'preparing':
        return task.value?.message || t('settings.update.progress.preparing')
      case 'restarting':
        return t('settings.update.progress.restarting')
      case 'waiting':
        return t('settings.update.progress.waiting')
      case 'done':
        return t('settings.update.progress.done')
      default:
        return ''
    }
  })

  const formatDate = (iso: string) => {
    if (!iso) return ''
    const parsed = new Date(iso)
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString()
  }

  /**
   * Version picker entries. The leading empty-value entry is "latest release";
   * the rest annotate each tag with its state and publication date, exactly as
   * the previous native <option> markup did.
   */
  // PrimeVue's Select treats an empty model value as "nothing selected" and shows
  // the placeholder instead of the matching option's label, so the default entry's
  // text has to be BOTH an option (so it can be picked again) and the placeholder
  // (so the collapsed control reads correctly at the default value).
  const latestOptionLabel = computed(
    () =>
      `${t('settings.update.latestOption')}${latestVersion.value ? ` (${latestVersion.value})` : ''}`,
  )

  const releaseOptions = computed(() => [
    {
      value: '',
      label: latestOptionLabel.value,
    },
    ...releases.value.map((release) => {
      let label = release.tag
      if (release.is_current) label += ` — ${t('settings.update.current')}`
      else if (release.prerelease) label += ` — ${t('settings.update.prerelease')}`
      if (release.published_at) label += ` (${formatDate(release.published_at)})`
      return { value: release.tag, label }
    }),
  ])

  const runUpdate = async () => {
    if (!canUpdate.value) return
    const version = targetVersion.value

    try {
      await startUpdate(version)
      notify.success(t('settings.update.toast.started'))
    } catch (err) {
      notify.apiError(err, t('settings.update.toast.startFailed'))
    }
  }

  /**
   * opkg path: download + verify only. No confirmation dialog — nothing on the
   * router changes except a file appearing in /tmp.
   */
  const runPrepare = async () => {
    if (!canUpdate.value) return
    try {
      await preparePackage(selectedTag.value || undefined)
    } catch (err) {
      notify.apiError(err, t('settings.update.opkg.prepareFailed'))
    }
  }

  /**
   * opkg path, one click: prepare, then install as soon as the package is
   * verified. Confirmed first — this one does restart the panel.
   */
  const runPackageUpdate = async () => {
    if (!canUpdate.value) return
    try {
      await preparePackage(selectedTag.value || undefined, true)
      notify.success(t('settings.update.toast.started'))
    } catch (err) {
      notify.apiError(err, t('settings.update.opkg.prepareFailed'))
    }
  }

  /**
   * A failed install from an earlier visit. The page reloads when the panel
   * returns, so without this a failure that restored the old version would
   * leave no trace on screen.
   */
  const lastFailedInstall = computed(() => {
    const last = status.value?.last_package_install
    if (!last || phase.value !== 'idle') return null
    return last.state === 'failed' || last.state === 'interrupted' ? last : null
  })

  return {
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
    isOpkgManaged,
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
  }
}
