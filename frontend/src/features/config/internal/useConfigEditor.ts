import Popover from '../../../shared/ui/volt/Popover.vue'
import { useWorkspaceActive, useWorkspaceDirty } from '../../../shared/ui/workspaceContext'
import { ref, onMounted, computed, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { configService } from '../client'
import { type SingBoxConfig } from '../../../shared/config/document'
import { useFieldJump } from './useFieldJump'
import { useConfigVersions } from './useConfigVersions'
import { useNotify } from '../../../shared/ui/useNotify'
import { useConfirm } from '../../../shared/ui/useConfirm'

export interface ConfigActions {
  reviewImpact(
    config: SingBoxConfig,
  ): Promise<{ revision: string; policies: { id: string; name: string; status?: string }[] }>
  restart(): Promise<unknown>
}

export function useConfigEditor(actions: ConfigActions) {
  const { t } = useI18n()

  const configContent = ref('')
  const originalContent = ref('')
  const revision = ref('')
  const narrow = window.matchMedia('(max-width: 639px)')
  const compact = ref(narrow.matches)
  function resize() {
    compact.value = narrow.matches
  }
  onMounted(() => narrow.addEventListener('change', resize))
  onUnmounted(() => narrow.removeEventListener('change', resize))
  const loading = ref(false)
  const saving = ref(false)
  const rawImpactPanel = ref<InstanceType<typeof Popover>>()
  const saveAnchor = ref<HTMLElement>()
  const rawReview = ref<{
    revision: string
    policies: { id: string; name: string; status?: string }[]
    content: string
  }>()
  async function saveReviewed() {
    if (!rawReview.value || saving.value) return
    if (rawReview.value.content !== configContent.value) {
      rawImpactPanel.value?.hide()
      rawReview.value = undefined
      await saveConfig()
      return
    }
    const submitted = rawReview.value
    saving.value = true
    try {
      await configService.saveConfig(JSON.parse(submitted.content), submitted.revision)
      revision.value = ''
      originalContent.value = submitted.content
      hasChanges.value = configContent.value !== submitted.content
      rawImpactPanel.value?.hide()
      rawReview.value = undefined
      notify.success(t('config.toast.savedOk'))
    } catch (error) {
      notify.apiError(error, t('config.toast.saveFailed'))
      rawReview.value = undefined
      rawImpactPanel.value?.hide()
    } finally {
      saving.value = false
    }
  }
  const validating = ref(false)
  const restarting = ref(false)
  const hasChanges = ref(false)
  useWorkspaceDirty(() => hasChanges.value)
  const workspaceActive = useWorkspaceActive()
  const isFullscreen = ref(false)
  const isSplit = ref(false)
  const editorTheme = ref<'vs-dark' | 'vs-light'>('vs-dark')
  const notify = useNotify()
  const { confirm } = useConfirm()

  const editorOptions = computed(() => ({
    automaticLayout: true,
    formatOnType: true,
    formatOnPaste: true,
    minimap: { enabled: !compact.value },
    lineNumbersMinChars: compact.value ? 2 : 5,
    scrollBeyondLastLine: false,
    fontSize: 14,
    tabSize: 2,
    // Folding (collapse/expand) options
    folding: true, // Enable code folding
    showFoldingControls: 'always', // 'always' | 'mouseover' | 'never'
    foldingStrategy: 'auto', // 'auto' | 'indentation'
    foldingHighlight: true, // Highlight folded regions
    // Additional helpful options for JSON editing
    lineNumbers: 'on',
    renderLineHighlight: 'all',
    bracketPairColorization: {
      enabled: true,
    },
    wordWrap: 'on',
    theme: editorTheme.value,
  }))

  onMounted(async () => {
    await loadConfig()
  })

  const loadConfig = async () => {
    revision.value = ''
    loading.value = true
    try {
      const { data, revision: loadedRevision } = await configService.getConfig()
      revision.value = loadedRevision ?? ''
      const jsonString = JSON.stringify(data, null, 2)
      configContent.value = jsonString
      originalContent.value = jsonString
      hasChanges.value = false
    } catch (err) {
      notify.apiError(err, t('config.toast.loadFailed'))
    } finally {
      loading.value = false
    }
  }

  watch(workspaceActive, (active) => {
    if (active && !hasChanges.value && !saving.value) void loadConfig()
  })

  const handleContentChange = (value: string) => {
    configContent.value = value
    hasChanges.value = value !== originalContent.value
  }

  const saveConfig = async () => {
    if (saving.value || loading.value) return
    const submitted = configContent.value
    saving.value = true
    try {
      const config = JSON.parse(submitted) as SingBoxConfig
      const latest = await configService.getConfig()
      if (
        JSON.stringify(latest.data, null, 2) !== originalContent.value &&
        !(await confirm({
          message: t('nav.configChanged'),
          confirmLabel: t('config.save'),
          tone: 'danger',
        }))
      )
        return
      const impact = await actions.reviewImpact(config)
      if (impact.policies.length) {
        rawReview.value = { ...impact, content: submitted }
        if (saveAnchor.value) rawImpactPanel.value?.showAt(saveAnchor.value)
        return
      }
      await configService.saveConfig(config, impact.revision)
      revision.value = ''
      originalContent.value = submitted
      hasChanges.value = configContent.value !== submitted
      notify.success(t('config.toast.savedOk'))
    } catch (err) {
      if (err instanceof SyntaxError) {
        notify.error(t('config.toast.checkSyntax'), t('config.toast.invalidJson'))
      } else {
        notify.apiError(err, t('config.toast.saveFailed'))
      }
    } finally {
      saving.value = false
    }
  }

  const validateConfig = async () => {
    validating.value = true
    try {
      const config = JSON.parse(configContent.value) as SingBoxConfig
      await configService.validateConfig(config)
      notify.success(t('config.toast.validDetail'), t('config.toast.validTitle'))
    } catch (err) {
      if (err instanceof SyntaxError) {
        notify.error(t('config.toast.checkSyntax'), t('config.toast.invalidJson'))
      } else {
        notify.apiError(
          err,
          t('config.toast.validationFailedDetail'),
          t('config.toast.validationFailedTitle'),
        )
      }
    } finally {
      validating.value = false
    }
  }

  const restartService = async () => {
    const ok = await confirm({
      title: t('config.restart'),
      message: t('config.confirm.restart'),
      confirmLabel: t('config.restart'),
    })
    if (!ok) return
    restarting.value = true
    try {
      await actions.restart()
      notify.success(t('config.toast.restartedDetail'), t('config.toast.restartedTitle'))
    } catch (err) {
      notify.apiError(err, t('config.toast.restartFailed'))
    } finally {
      restarting.value = false
    }
  }

  const resetChanges = async () => {
    if (
      saving.value ||
      !(await confirm({
        message: t('config.confirm.reset'),
        confirmLabel: t('config.reset'),
        tone: 'danger',
      }))
    )
      return
    configContent.value = originalContent.value
    hasChanges.value = false
  }

  const toggleFullscreen = () => {
    isFullscreen.value = !isFullscreen.value
  }

  const toggleTheme = () => {
    editorTheme.value = editorTheme.value === 'vs-dark' ? 'vs-light' : 'vs-dark'
  }

  const toggleSplit = () => {
    isSplit.value = !isSplit.value
  }

  const formatDocument = () => {
    if (saving.value) return
    try {
      const parsed = JSON.parse(configContent.value)
      handleContentChange(JSON.stringify(parsed, null, 2))
    } catch {
      notify.error(t('config.toast.cannotFormat'), t('config.toast.invalidJson'))
    }
  }

  // Keyboard shortcut
  const handleKeyDown = (e: KeyboardEvent) => {
    if (!workspaceActive.value) return
    // Ctrl+S or Cmd+S to save
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault()
      if (hasChanges.value && !saving.value) {
        saveConfig()
      }
    }
  }

  onMounted(() => {
    document.addEventListener('keydown', handleKeyDown)
  })

  onUnmounted(() => {
    document.removeEventListener('keydown', handleKeyDown)
  })

  const versions = useConfigVersions(configContent, loading, loadConfig)
  const route = useRoute()
  // A migration links to its own snapshot. Wait for the editor to load and
  // leave an existing draft intact, as for a manually opened history diff.
  let openedBackup: number | undefined
  watch(
    [workspaceActive, () => route.query.backup, loading],
    async ([active, backup, pending]) => {
      if (!active || typeof backup !== 'string') {
        openedBackup = undefined
        return
      }
      const id = Number(backup)
      if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        openedBackup === id ||
        pending ||
        !configContent.value
      )
        return
      openedBackup = id
      await versions.openVersions()
      if (!workspaceActive.value || openedBackup !== id || !versions.showVersions.value) return
      const version = versions.versions.value.find((item) => item.id === id)
      if (version) await versions.openDiff(version)
      else notify.error(t('config.toast.loadVersionFailed'))
    },
    { flush: 'post' },
  )

  return {
    ...versions,
    compact,
    ...useFieldJump(configContent, hasChanges, revision, loading),
    t,
    configContent,
    loading,
    saving,
    rawImpactPanel,
    saveAnchor,
    rawReview,
    saveReviewed,
    validating,
    restarting,
    hasChanges,
    isFullscreen,
    isSplit,
    editorTheme,
    editorOptions,
    handleContentChange,
    saveConfig,
    validateConfig,
    restartService,
    resetChanges,
    toggleFullscreen,
    toggleTheme,
    toggleSplit,
    formatDocument,
  }
}
