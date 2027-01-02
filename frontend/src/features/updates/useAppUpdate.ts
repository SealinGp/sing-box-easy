import { computed, readonly, ref } from 'vue'
import { isDifferentRelease } from './internal/appRelease'
import { versionService } from './client'
import type { IpkPlan, ReleaseInfo, SelfUpdateInfo, UpdateTask, VersionStatus } from './version'
import { packageInstallFailureText, packageInstallVerdict } from './internal/packageInstall'

/**
 * App version / self-update state.
 *
 * State lives at module scope so the sidebar badge and the Settings page share
 * one source of truth (and one poll loop) instead of each running their own.
 */

/** Where the update flow currently is, from the user's point of view. */
export type UpdatePhase =
  | 'idle'
  | 'updating' // downloading + installing
  | 'preparing' // downloading + verifying an .ipk for a manual install
  | 'prepared' // .ipk on disk, waiting for the operator to run the command
  | 'restarting' // files swapped, process re-executing
  | 'waiting' // polling until the server answers again
  | 'done' // about to reload the page
  | 'failed'

/** How often to poll the update task while it runs. */
const TASK_POLL_INTERVAL_MS = 1000

/** How often to probe the server while it restarts. */
const SERVER_PROBE_INTERVAL_MS = 2000

/** Give up waiting for the restarted server after this long. */
const SERVER_PROBE_TIMEOUT_MS = 120_000

/**
 * How long to wait for a package install. Longer than a plain restart: opkg
 * unpacks a ~45 MB binary onto flash before the panel comes back.
 */
const PACKAGE_INSTALL_TIMEOUT_MS = 240_000

const status = ref<VersionStatus | null>(null)
const releases = ref<ReleaseInfo[]>([])
const task = ref<UpdateTask | null>(null)
const phase = ref<UpdatePhase>('idle')
const errorMessage = ref('')
const checking = ref(false)
const loadingReleases = ref(false)

let pollTimer: ReturnType<typeof setTimeout> | null = null

/**
 * Set by the one-click path: install as soon as the package is prepared,
 * instead of stopping to show the command.
 */
let installWhenPrepared = false

// Shared with the rest of the module-level state above: every caller of
// useAppUpdate() must see the same in-flight status request, otherwise the
// de-duplication in refreshStatus() only ever covers a single component.
let statusInFlight: Promise<VersionStatus | null> | null = null

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const clearPoll = () => {
  if (pollTimer !== null) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
}

export function useAppUpdate() {
  /**
   * True while work is in flight and the UI must stay locked. `prepared` is
   * excluded: the download finished and the operator now needs the controls
   * back to pick another version or re-prepare.
   */
  const busy = computed(
    () => phase.value !== 'idle' && phase.value !== 'failed' && phase.value !== 'prepared',
  )

  /**
   * How this install can be upgraded. Defaults to the automatic tarball path
   * so the UI behaves as before until the backend says otherwise.
   */
  const selfUpdate = computed<SelfUpdateInfo>(
    () =>
      status.value?.self_update ?? {
        method: 'tarball',
        automatic: true,
        architecture: '',
        feed_provides: false,
        feed_known: false,
      },
  )

  /** True when a package manager owns this install, so updates go through a package. */
  const isPackageManaged = computed(() => ['opkg', 'apk'].includes(selfUpdate.value.method))

  /** True when the panel can install a prepared package without SSH. */
  const canInstallPackage = computed(
    () => isPackageManaged.value && Boolean(selfUpdate.value.install_supported),
  )

  /** The prepared package, once a prepare task has finished. */
  const plan = computed<IpkPlan | null>(() => task.value?.plan ?? null)

  const recovering = computed(() => ['restarting', 'waiting', 'done'].includes(phase.value))

  /** Progress percentage for the bar; 100 once we're waiting on the restart. */
  const progress = computed(() => {
    if (recovering.value) {
      return 100
    }
    return task.value?.progress ?? 0
  })

  /**
   * True when a strictly newer release exists. A dev build (no version stamp)
   * cannot be compared, so it never shows the "out of date" badge even though
   * the backend permits updating it.
   */
  const hasUpdate = computed(
    () => Boolean(status.value?.has_update) && Boolean(status.value?.current_known),
  )

  /**
   * True when the backend is willing to install something newer. Unlike
   * `hasUpdate` this also covers unstamped builds, which the backend treats as
   * "anything is newer" — those installs genuinely should be updated, so the
   * sidebar still prompts for them.
   */
  const updateOffered = computed(
    () => Boolean(status.value?.has_update) && Boolean(status.value?.latest_version),
  )

  const currentVersion = computed(() => status.value?.current_version ?? '')
  const latestVersion = computed(() => status.value?.latest_version ?? '')

  /**
   * Fetch the version status. Never throws — a GitHub outage or rate limit is
   * surfaced through `status.check_error` so the page still renders.
   *
   * Unforced calls share one in-flight request. Landing directly on Settings
   * mounts the navigation shell and the embedded update panel in the same
   * tick, and both ask for the status: without this they fire two identical
   * requests, and whichever returns first clears `checking`, stopping the
   * "Checking…" spinner while the other is still running. An explicit
   * `force` (the "Check again" button) always issues a fresh request.
   */
  const refreshStatus = (force = false): Promise<VersionStatus | null> => {
    if (!force && statusInFlight) return statusInFlight
    statusInFlight = doRefreshStatus(force).finally(() => {
      statusInFlight = null
    })
    return statusInFlight
  }

  const doRefreshStatus = async (force: boolean): Promise<VersionStatus | null> => {
    checking.value = true
    try {
      const next = await versionService.getStatus(force)
      status.value = next

      // Adopt an update started by another browser tab / session so this view
      // shows live progress instead of an idle button.
      if (next.updating && next.running_task_id && phase.value === 'idle') {
        void resumeTask(next.running_task_id)
      }
      return next
    } catch (err) {
      errorMessage.value = err instanceof Error ? err.message : String(err)
      return null
    } finally {
      checking.value = false
    }
  }

  /** Load the release list for the version picker. Throws on failure. */
  const loadReleases = async (force = false): Promise<ReleaseInfo[]> => {
    loadingReleases.value = true
    try {
      const list = await versionService.listReleases(force)
      releases.value = list.releases
      return list.releases
    } finally {
      loadingReleases.value = false
    }
  }

  /**
   * Start an update. Pass a tag to pin a specific release, or omit it for the
   * latest. Resolves as soon as the task is accepted; progress then arrives
   * through the polled `task` ref.
   */
  const startUpdate = async (version?: string): Promise<void> => {
    clearPoll()
    errorMessage.value = ''
    phase.value = 'updating'

    try {
      const started = await versionService.startUpdate(version)
      task.value = started
      pollTask(started.id)
    } catch (err) {
      phase.value = 'failed'
      errorMessage.value = err instanceof Error ? err.message : String(err)
      throw err
    }
  }

  /**
   * Download and verify the OpenWrt package. Resolves once
   * the task is accepted; the file lands on the router and the finished task
   * carries the command to run.
   */
  const preparePackage = async (version?: string, thenInstall = false): Promise<void> => {
    clearPoll()
    errorMessage.value = ''
    phase.value = 'preparing'
    installWhenPrepared = thenInstall

    try {
      const started = await versionService.preparePackage(version)
      task.value = started
      pollPrepare(started.id)
    } catch (err) {
      phase.value = 'failed'
      errorMessage.value = err instanceof Error ? err.message : String(err)
      throw err
    }
  }

  /**
   * Poll a prepare task. Deliberately separate from `pollTask`: nothing
   * restarts here, so a transport failure is a real error rather than the
   * expected restart signal, and completion must not reload the page.
   */
  const pollPrepare = (taskId: string) => {
    const tick = async () => {
      try {
        const next = await versionService.getTask(taskId)
        task.value = next

        if (next.status === 'failed') {
          phase.value = 'failed'
          errorMessage.value = next.error || next.message
          return
        }

        if (next.status === 'completed') {
          phase.value = next.plan ? 'prepared' : 'failed'
          if (!next.plan) {
            errorMessage.value =
              'The package finished downloading but no install command was returned.'
            return
          }
          // An unverified package is never installed unattended — stop on the
          // prepared view, where the warning and the manual command are.
          if (installWhenPrepared && next.plan.verified) {
            await installPackage()
          }
          return
        }

        pollTimer = setTimeout(tick, TASK_POLL_INTERVAL_MS)
      } catch (err) {
        phase.value = 'failed'
        errorMessage.value = err instanceof Error ? err.message : String(err)
      }
    }

    pollTimer = setTimeout(tick, TASK_POLL_INTERVAL_MS)
  }

  /**
   * Install the prepared package. The panel is restarted by the install, so
   * from here the outcome is read off whichever panel process answers next.
   * Never throws: a refusal lands in the failed phase with the server's reason.
   */
  const installPackage = async (): Promise<void> => {
    const prepared = task.value
    if (!prepared?.plan) return
    const target = prepared.plan.version
    const from = prepared.from_version

    clearPoll()
    installWhenPrepared = false
    errorMessage.value = ''
    phase.value = 'restarting'

    try {
      task.value = await versionService.installPackage(prepared.id)
    } catch (err) {
      phase.value = 'failed'
      errorMessage.value = err instanceof Error ? err.message : String(err)
      return
    }
    await waitForPackageInstall(target, from)
  }

  /**
   * Probe until the install is known to have finished. Unlike `waitForServer`,
   * "the server answers" proves nothing here: the old panel keeps answering
   * until the helper stops it, and it is the old panel again after a failed
   * install. See `packageInstallVerdict`.
   */
  const waitForPackageInstall = async (target: string, from: string): Promise<void> => {
    phase.value = 'waiting'
    const deadline = Date.now() + PACKAGE_INSTALL_TIMEOUT_MS
    let sawOutage = false

    while (Date.now() < deadline) {
      await sleep(SERVER_PROBE_INTERVAL_MS)
      let next: VersionStatus
      try {
        next = await versionService.getStatus(false)
      } catch {
        sawOutage = true
        continue
      }

      const verdict = packageInstallVerdict({ status: next, target, from, sawOutage })
      if (verdict === 'succeeded') {
        phase.value = 'done'
        return
      }
      if (verdict === 'failed') {
        status.value = next
        phase.value = 'failed'
        errorMessage.value = packageInstallFailureText(next.last_package_install)
        return
      }
    }

    phase.value = 'failed'
    errorMessage.value =
      'The install did not report a result in time. Reload the page to check which version is running.'
  }

  /** Attach to an already-running task (e.g. started in another tab). */
  const resumeTask = async (taskId: string): Promise<void> => {
    clearPoll()
    phase.value = 'updating'
    pollTask(taskId)
  }

  /**
   * Poll a task until it reaches a terminal state.
   *
   * A failed poll is NOT treated as an error: once the new binary is installed
   * the process re-executes, so the server legitimately stops answering
   * mid-poll. That transition is indistinguishable from a normal restart, so a
   * transport failure after install simply moves us to the waiting phase.
   */
  const pollTask = (taskId: string) => {
    const tick = async () => {
      try {
        const next = await versionService.getTask(taskId)
        task.value = next

        if (next.status === 'failed') {
          phase.value = 'failed'
          errorMessage.value = next.error || next.message
          return
        }

        if (next.status === 'completed' || next.status === 'restarting') {
          phase.value = 'restarting'
          await waitForServer()
          return
        }

        pollTimer = setTimeout(tick, TASK_POLL_INTERVAL_MS)
      } catch {
        // The server went away — that is the expected restart signal.
        phase.value = 'restarting'
        await waitForServer()
      }
    }

    pollTimer = setTimeout(tick, TASK_POLL_INTERVAL_MS)
  }

  /** Probe the API until the restarted server answers, then reload the page. */
  const waitForServer = async (): Promise<void> => {
    phase.value = 'waiting'
    const deadline = Date.now() + SERVER_PROBE_TIMEOUT_MS

    while (Date.now() < deadline) {
      await sleep(SERVER_PROBE_INTERVAL_MS)
      try {
        const next = await versionService.getStatus(false)
        // The old process can still answer a probe while the update is finishing.
        if (
          next.updating ||
          (next.current_known &&
            isDifferentRelease(next.current_version, task.value?.to_version ?? ''))
        )
          continue
        phase.value = 'done'
        return
      } catch {
        // Still restarting — keep probing.
      }
    }

    phase.value = 'failed'
    errorMessage.value =
      'The server did not come back within the expected time. Reload the page manually to check.'
  }

  /** Reset after a failure so the user can retry. */
  const reset = () => {
    clearPoll()
    installWhenPrepared = false
    phase.value = 'idle'
    task.value = null
    errorMessage.value = ''
  }

  return {
    status: readonly(status),
    releases: readonly(releases),
    task: readonly(task),
    phase: readonly(phase),
    errorMessage: readonly(errorMessage),
    checking: readonly(checking),
    loadingReleases: readonly(loadingReleases),
    busy,
    recovering,
    progress,
    hasUpdate,
    updateOffered,
    currentVersion,
    latestVersion,
    selfUpdate,
    isPackageManaged,
    canInstallPackage,
    plan,
    refreshStatus,
    loadReleases,
    startUpdate,
    preparePackage,
    installPackage,
    reset,
  }
}
