import { computed, onUnmounted, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { configService } from '../client'
import type { ConfigVersion } from '../versions'
import { useNotify } from '../../../shared/ui/useNotify'
import { useConfirm } from '../../../shared/ui/useConfirm'

export function useConfigVersions(
  configContent: Readonly<Ref<string>>,
  loading: Ref<boolean>,
  loadConfig: () => Promise<void>,
) {
  const { t, locale } = useI18n()
  const notify = useNotify()
  const { confirm } = useConfirm()
  // --- Config version history (Versions modal) ---
  const showVersions = ref(false)
  const versions = ref<ConfigVersion[]>([])
  const versionsLoading = ref(false)
  // Retention window for auto-deletion of old versions. Mirrors the backend
  // constant configversion.DefaultMaxAge (60 days); the daily cron removes
  // anything older.
  const versionRetentionDays = 60
  // Multi-select for batch delete.
  const selectedVersionIds = ref<Set<number>>(new Set())
  const batchDeleting = ref(false)
  const allVersionsSelected = computed(
    () =>
      versions.value.length > 0 && versions.value.every((v) => selectedVersionIds.value.has(v.id)),
  )
  // `now` ticks while the versions modal is open so the relative "x ago" labels
  // stay fresh without a full reload.
  const now = ref(Date.now())
  let nowTimer: ReturnType<typeof setInterval> | undefined
  // Diff view (within the versions modal)
  const showDiff = ref(false)
  const diffVersionId = ref<number | null>(null)
  const diffOriginal = ref('') // selected version content
  const diffModified = ref('') // current editor content

  // --- Versions modal ---

  const openVersions = async () => {
    showVersions.value = true
    showDiff.value = false
    selectedVersionIds.value = new Set()
    now.value = Date.now()
    if (!nowTimer) nowTimer = setInterval(() => (now.value = Date.now()), 30000)
    await loadVersions()
  }

  const closeVersions = () => {
    showVersions.value = false
    showDiff.value = false
    selectedVersionIds.value = new Set()
    if (nowTimer) {
      clearInterval(nowTimer)
      nowTimer = undefined
    }
  }

  const loadVersions = async () => {
    versionsLoading.value = true
    try {
      const { data } = await configService.listVersions()
      versions.value = data.versions || []
      // Drop any selected ids that no longer exist.
      const present = new Set(versions.value.map((v) => v.id))
      selectedVersionIds.value = new Set(
        [...selectedVersionIds.value].filter((id) => present.has(id)),
      )
    } catch (err) {
      notify.apiError(err, t('config.toast.loadVersionsFailed'))
    } finally {
      versionsLoading.value = false
    }
  }

  const toggleSelectVersion = (id: number) => {
    const next = new Set(selectedVersionIds.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    selectedVersionIds.value = next
  }

  const toggleSelectAllVersions = () => {
    if (allVersionsSelected.value) {
      selectedVersionIds.value = new Set()
    } else {
      selectedVersionIds.value = new Set(versions.value.map((v) => v.id))
    }
  }

  const batchDeleteVersions = async () => {
    const ids = [...selectedVersionIds.value]
    if (ids.length === 0) return
    const ok = await confirm({
      title: t('config.versionsModal.deleteSelected'),
      message: t('config.confirm.deleteBatch', { n: ids.length }),
      confirmLabel: t('common.delete'),
      action: 'delete',
      tone: 'danger',
    })
    if (!ok) return
    batchDeleting.value = true
    versionsLoading.value = true
    try {
      await configService.deleteVersionsBatch(ids)
      // If the diff view is open on a deleted version, drop back to the list.
      if (showDiff.value && diffVersionId.value !== null && ids.includes(diffVersionId.value)) {
        showDiff.value = false
        diffVersionId.value = null
      }
      selectedVersionIds.value = new Set()
      await loadVersions()
      notify.success(t('config.toast.deletedBatch', { n: ids.length }))
    } catch (err) {
      notify.apiError(err, t('config.toast.deleteFailed'))
    } finally {
      batchDeleting.value = false
      versionsLoading.value = false
    }
  }

  const openDiff = async (v: ConfigVersion) => {
    try {
      const { data } = await configService.getVersion(v.id)
      diffOriginal.value = JSON.stringify(data, null, 2)
      diffModified.value = configContent.value
      diffVersionId.value = v.id
      showDiff.value = true
    } catch (err) {
      notify.apiError(err, t('config.toast.loadVersionFailed'))
    }
  }

  const rollbackTo = async (v: ConfigVersion) => {
    const ok = await confirm({
      title: t('config.versionsModal.rollback'),
      message: t('config.confirm.rollback', { id: v.id }),
      confirmLabel: t('config.versionsModal.rollback'),
    })
    if (!ok) return
    loading.value = true
    try {
      await configService.rollbackToVersion(v.id)
      await loadConfig()
      closeVersions()
      notify.success(t('config.toast.rolledBack', { id: v.id }))
    } catch (err) {
      notify.apiError(err, t('config.toast.rollbackFailed'))
    } finally {
      loading.value = false
    }
  }

  const deleteVersion = async (v: ConfigVersion) => {
    const ok = await confirm({
      title: t('config.versionsModal.delete'),
      message: t('config.confirm.delete', { id: v.id }),
      confirmLabel: t('common.delete'),
      action: 'delete',
      tone: 'danger',
    })
    if (!ok) return
    versionsLoading.value = true
    try {
      await configService.deleteVersion(v.id)
      // If the diff view is open on the version we just removed, drop back to the list.
      if (showDiff.value && diffVersionId.value === v.id) {
        showDiff.value = false
        diffVersionId.value = null
      }
      await loadVersions()
      notify.success(t('config.toast.deleted', { id: v.id }))
    } catch (err) {
      notify.apiError(err, t('config.toast.deleteFailed'))
    } finally {
      versionsLoading.value = false
    }
  }

  const formatBytes = (n: number) => {
    if (n < 1024) return `${n} B`
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
    return `${(n / 1024 / 1024).toFixed(1)} MB`
  }

  const formatTime = (s: string) => {
    const d = new Date(s)
    return isNaN(d.getTime()) ? s : d.toLocaleString()
  }

  // formatRelative returns a locale-aware "x ago" string relative to `now` (e.g.
  // "5 minutes ago" / "5 分钟前"). Returns '' for unparseable timestamps.
  const formatRelative = (s: string): string => {
    const ts = new Date(s).getTime()
    if (isNaN(ts)) return ''
    const diffSec = Math.round((ts - now.value) / 1000) // negative = in the past
    const abs = Math.abs(diffSec)
    let value: number
    let unit: Intl.RelativeTimeFormatUnit
    if (abs < 60) {
      value = diffSec
      unit = 'second'
    } else if (abs < 3600) {
      value = Math.round(diffSec / 60)
      unit = 'minute'
    } else if (abs < 86400) {
      value = Math.round(diffSec / 3600)
      unit = 'hour'
    } else if (abs < 2592000) {
      value = Math.round(diffSec / 86400)
      unit = 'day'
    } else if (abs < 31536000) {
      value = Math.round(diffSec / 2592000)
      unit = 'month'
    } else {
      value = Math.round(diffSec / 31536000)
      unit = 'year'
    }
    return new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' }).format(value, unit)
  }

  onUnmounted(() => {
    if (nowTimer) clearInterval(nowTimer)
  })

  return {
    showVersions,
    versions,
    versionsLoading,
    versionRetentionDays,
    selectedVersionIds,
    batchDeleting,
    allVersionsSelected,
    showDiff,
    diffVersionId,
    diffOriginal,
    diffModified,
    openVersions,
    closeVersions,
    toggleSelectAllVersions,
    toggleSelectVersion,
    batchDeleteVersions,
    openDiff,
    rollbackTo,
    deleteVersion,
    formatTime,
    formatRelative,
    formatBytes,
  }
}
