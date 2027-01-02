import { computed, ref, watch, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useServiceStore } from '../features/service/store'
import { serviceControlService as control } from '../features/service/client'
import { experimentalService } from '../features/experimental/client'
import { runtimeService } from '../features/proxies/client'
import { useWorkspaceActive, useWorkspaceDirty } from '../shared/ui/workspaceContext'
import { useConfirm } from '../shared/ui/useConfirm'
import { activation, sameRevisions } from '../shared/config/activation'
import { apiErrorMessage } from '../shared/apiErrorMessage'
import { configSnapshot } from '../shared/config/configSnapshot'
import type { ClashAPI } from '../shared/config/document'
import { clashEnabled, readClash } from './clashAccess'
import {
  activationLabel,
  controllerDraft,
  ownSave,
  validController,
  withController,
} from './clashSetup'

export function useClashSetup() {
  const { t } = useI18n()
  const { confirm } = useConfirm()
  const service = useServiceStore()
  const active = useWorkspaceActive()
  const saved = shallowRef<ClashAPI>()
  const snapshot = configSnapshot(() => t('nav.stalePage'))
  const draft = ref(controllerDraft({}))
  const custom = ref(false)
  const error = ref('')
  const runtimeError = ref('')
  const phase = ref('')
  const busy = computed(() => !!phase.value)
  const configured = computed(() => !!saved.value?.external_controller?.trim())
  const running = computed(() => service.status?.status === 'running')
  const unknown = computed(
    () => service.error || !service.status || service.status.status === 'unknown',
  )
  const dirty = computed(
    () =>
      custom.value &&
      JSON.stringify(draft.value) !== JSON.stringify(controllerDraft(saved.value ?? {})),
  )
  useWorkspaceDirty(() => dirty.value)
  const ready = computed(
    () =>
      !busy.value &&
      configured.value &&
      running.value &&
      !unknown.value &&
      !runtimeError.value &&
      !error.value &&
      !custom.value,
  )
  const label = computed(() => activationLabel(configured.value, running.value, custom.value))
  const pending = computed(() => activation.current.value?.state === 'pending')
  const invalid = computed(() => custom.value && !validController(draft.value.address))
  let ownRevision = ''
  function remember(data: ClashAPI) {
    saved.value = data
    snapshot.remember(data)
    draft.value = controllerDraft(data)
  }
  async function refresh() {
    if (busy.value) return
    phase.value = 'checking'
    error.value = ''
    try {
      const [data] = await Promise.all([readClash(), service.fetch(), activation.refresh(true)])
      if (dirty.value) snapshot.assertCurrent(data)
      else remember(data)
      runtimeError.value = ''
    } catch (e) {
      error.value = apiErrorMessage(e, t('nav.clash.failed'))
    } finally {
      phase.value = ''
    }
  }
  watch(
    active,
    (on) => {
      if (on) void refresh()
    },
    { immediate: true },
  )
  function runtimeFailed(message: string) {
    if (!ready.value || !message) return
    runtimeError.value = message
    void activation.refresh(true)
    // Recheck the file when another session may have disabled the controller.
    void readClash()
      .then((data) => {
        if (!busy.value && !dirty.value && !data.external_controller?.trim()) {
          remember(data)
          runtimeError.value = ''
        }
      })
      .catch(() => undefined)
  }
  async function enable() {
    if (busy.value || activation.busy.value || !saved.value || invalid.value || unknown.value)
      return
    const wasRunning = running.value
    const action = t('nav.clash.' + label.value)
    phase.value = 'checking'
    error.value = ''
    try {
      const before = await activation.refresh(true)
      if (!before?.saved) throw new Error(t('nav.clash.unverified'))
      if (before.state === 'pending' && before.saved !== ownRevision) {
        if (
          !(await confirm({
            title: t('nav.clash.pending'),
            message: t('nav.clash.pendingBody'),
            confirmLabel: action,
          }))
        )
          return
      }
      const [latest, checked] = await Promise.all([
        readClash(),
        activation.refresh(true),
        service.fetch(),
      ])
      snapshot.assertCurrent(latest)
      if (!sameRevisions(before, checked) || unknown.value || wasRunning !== running.value)
        throw new Error(t('nav.clash.changed'))
      let target = before
      if (!configured.value || custom.value) {
        const next = withController(latest, draft.value, custom.value)
        if (JSON.stringify(next) !== JSON.stringify(latest)) {
          phase.value = 'saving'
          await experimentalService.updateClashAPI(next)
          remember(next)
          clashEnabled.value = true
          const after = await activation.refresh(true)
          if (!after || !ownSave(before, after)) throw new Error(t('nav.clash.changed'))
          target = after
          ownRevision = target.saved
        }
        custom.value = false
      }
      phase.value = wasRunning ? 'restarting' : 'starting'
      if (!sameRevisions(target, await activation.refresh(true)))
        throw new Error(t('nav.clash.changed'))
      if (activation.busy.value) throw new Error(t('nav.clash.changed'))
      if (wasRunning && target.state === 'pending') {
        await activation.restart(target, () => control.restartService())
        if (activation.issue.value) throw new Error(t('managed.ux.' + activation.issue.value))
      } else if (wasRunning) {
        await control.restartService()
      } else {
        await control.startService()
      }
      phase.value = 'waiting'
      runtimeError.value = ''
      for (const delay of [0, 500, 1000, 2000]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
        await service.fetch()
        if (!running.value) continue
        try {
          await runtimeService.getProxies()
          runtimeError.value = ''
          ownRevision = ''
          return
        } catch (e) {
          runtimeError.value = apiErrorMessage(e, t('nav.clash.unreachable'))
        }
      }
      throw new Error(t('nav.clash.timeout'))
    } catch (e) {
      error.value = apiErrorMessage(e, t('nav.clash.failed'))
    } finally {
      await Promise.all([service.fetch(), activation.refresh(true)])
      phase.value = ''
    }
  }
  return {
    saved,
    draft,
    custom,
    configured,
    running,
    unknown,
    error,
    runtimeError,
    phase,
    busy,
    ready,
    label,
    pending,
    invalid,
    refresh,
    enable,
    runtimeFailed,
  }
}
