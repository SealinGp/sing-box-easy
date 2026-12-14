import { useConfigCatalog } from '../../../shared/config/catalog'
import { ref, computed, onMounted, watch } from 'vue'
import { coreProfile } from '../../../shared/config/coreProfile'
import { ruleSetPayload } from '../../../shared/config/downloads/model'
import { useWorkspaceActive } from '../../../shared/ui/workspaceContext'
import { useI18n } from 'vue-i18n'
import type { RuleSet } from '../../../shared/config/routeConfig'
import { routeService } from '../client'
import { useToast } from 'primevue'
import { useRouteStore } from '../store'
import { storeToRefs } from 'pinia'
import { useFocusTarget } from '../../../shared/ui/useFocusTarget'
import { useConfirm } from '../../../shared/ui/useConfirm'
import { useRouter } from 'vue-router'

export function useRuleSetEditor(rename: (before: RuleSet, after: RuleSet) => Promise<void>) {
  const toast = useToast()
  const { t } = useI18n()
  const { confirm } = useConfirm()
  const router = useRouter()
  const routeStore = useRouteStore()
  const { ruleSets, loading } = storeToRefs(routeStore)
  // Needed to offer download_detour choices and to tell a proxy group apart from
  // a direct outbound when warning about the startup deadlock.
  const catalog = useConfigCatalog()
  const { outbounds } = catalog

  const supported = computed(() => !!coreProfile.info.value?.compatibility?.download_clients)
  const modern = ref(false)
  const waitingForProfile = computed(() => !coreProfile.loaded.value)
  const clientBlocked = ref(false)
  const clientBusy = ref(false)
  const saveError = ref('')
  const active = useWorkspaceActive()
  watch([active, () => coreProfile.info.value?.compatibility?.revision], ([visible, revision]) => {
    if (visible && revision) void routeStore.fetchRuleSets().catch(() => undefined)
  })

  // State for dialog
  const showAddRuleSetDialog = ref(false)
  const editingRuleSet = ref<{ original: RuleSet; ruleSet: RuleSet } | null>(null)

  const saving = ref(false)
  const localEditor = ref<{ initialTag: string; existing: boolean } | null>(null)
  const localSavedMessage = ref('')
  const currentRuleSetPath = computed({
    get: () => (editingRuleSet.value?.ruleSet ?? ruleSetForm.value).path ?? '',
    set: (value) => {
      ;(editingRuleSet.value?.ruleSet ?? ruleSetForm.value).path = value
    },
  })
  async function localSaved() {
    localEditor.value = null
    dialogVisible.value = false
    localSavedMessage.value = t('localRules.saved')
    await routeStore.fetchRuleSets()
  }

  // Form data
  const ruleSetForm = ref<RuleSet>({ tag: '', type: 'remote', format: 'source' })

  const typeOptions = computed(() => [
    { label: t('route.ruleSets.types.remote'), value: 'remote' },
    { label: t('route.ruleSets.types.local'), value: 'local' },
  ])

  // Computed properties for v-model
  const currentRuleSetTag = computed({
    get: () => (editingRuleSet.value ? editingRuleSet.value.ruleSet.tag : ruleSetForm.value.tag),
    set: (val) => {
      if (editingRuleSet.value) {
        editingRuleSet.value.ruleSet.tag = val
      } else {
        ruleSetForm.value.tag = val
      }
    },
  })

  const currentRuleSetType = computed({
    get: () => (editingRuleSet.value ? editingRuleSet.value.ruleSet.type : ruleSetForm.value.type),
    set: (val) => {
      if (editingRuleSet.value) {
        editingRuleSet.value.ruleSet.type = val
      } else {
        ruleSetForm.value.type = val
      }
    },
  })

  const currentRuleSetUrl = computed({
    get: () => (editingRuleSet.value ? editingRuleSet.value.ruleSet.url : ruleSetForm.value.url),
    set: (val) => {
      if (editingRuleSet.value) {
        editingRuleSet.value.ruleSet.url = val
      } else {
        ruleSetForm.value.url = val
      }
    },
  })

  const currentRuleSetDownloadDetour = computed({
    get: () =>
      (editingRuleSet.value
        ? editingRuleSet.value.ruleSet.download_detour
        : ruleSetForm.value.download_detour) ?? '',
    set: (val) => {
      // Empty means "unset" — sing-box then dials through route.final. Store it
      // as undefined rather than "" so the key is omitted from the config.
      const next = val || undefined
      if (editingRuleSet.value) {
        editingRuleSet.value.ruleSet.download_detour = next
      } else {
        ruleSetForm.value.download_detour = next
      }
    },
  })

  /**
   * Outbound tags offered as the download detour.
   *
   * Direct-type outbounds are listed first because they are the only ones that
   * are always safe here (see detourWarning): a rule-set download happens during
   * startup, before any proxy group has settled.
   */
  const detourOptions = computed(() => {
    const groupTypes = new Set(['selector', 'urltest'])
    const entries = outbounds.value.map((ob: any) => ({
      label: groupTypes.has(ob.type) ? `${ob.tag} (${ob.type})` : ob.tag,
      value: ob.tag,
      type: ob.type as string,
    }))
    const rank = (t: string) => (t === 'direct' ? 0 : groupTypes.has(t) ? 2 : 1)
    entries.sort((a, b) => rank(a.type) - rank(b.type))
    return [{ label: t('route.ruleSets.form.detourDefault'), value: '', type: '' }, ...entries]
  })

  /**
   * Warn when the chosen detour is a proxy group.
   *
   * sing-box initialises remote rule-sets during startup and treats a failure as
   * fatal. If the download goes through a selector/urltest group, startup cannot
   * finish until that group has a healthy node — and a large urltest group has
   * not converged yet at that point. The observed result is
   * "initialize rule-set: ... timeout: no recent network activity" followed by a
   * procd crash loop. A direct outbound has no such dependency.
   */
  const detourWarning = computed(() => {
    if (currentRuleSetType.value !== 'remote') return ''
    const selected = currentRuleSetDownloadDetour.value
    if (!selected) return t('route.ruleSets.form.detourUnsetWarning')
    const match = outbounds.value.find((ob: any) => ob.tag === selected)
    if (match && (match.type === 'selector' || match.type === 'urltest')) {
      return t('route.ruleSets.form.detourGroupWarning', { type: match.type })
    }
    return ''
  })

  const currentRuleSetUpdateInterval = computed({
    get: () =>
      editingRuleSet.value
        ? editingRuleSet.value.ruleSet.update_interval
        : ruleSetForm.value.update_interval,
    set: (val) => {
      if (editingRuleSet.value) {
        editingRuleSet.value.ruleSet.update_interval = val
      } else {
        ruleSetForm.value.update_interval = val
      }
    },
  })

  // Dialog visibility
  const dialogVisible = computed({
    get: () => showAddRuleSetDialog.value || !!editingRuleSet.value,
    set: (val) => {
      if (!val) {
        showAddRuleSetDialog.value = false
        editingRuleSet.value = null
        ruleSetForm.value = { tag: '', type: 'remote', format: 'source' }
      }
    },
  })

  const currentDraft = computed({
    get: () => editingRuleSet.value?.ruleSet ?? ruleSetForm.value,
    set: (value: RuleSet) => {
      if (editingRuleSet.value) editingRuleSet.value.ruleSet = value
      else ruleSetForm.value = value
    },
  })
  const blocked = computed(
    () =>
      currentRuleSetType.value === 'remote' &&
      (waitingForProfile.value || (modern.value && clientBlocked.value)),
  )
  watch(
    dialogVisible,
    (open) => {
      if (open) {
        saveError.value = ''
        modern.value = supported.value
        clientBlocked.value = modern.value
        clientBusy.value = false
      }
    },
    { flush: 'sync' },
  )

  watch(waitingForProfile, (waiting) => {
    if (!waiting && dialogVisible.value) {
      modern.value = supported.value
      clientBlocked.value = modern.value
    }
  })

  // Functions
  function startEditRuleSet(ruleSet: RuleSet) {
    saveError.value = ''
    clientBlocked.value = modern.value
    editingRuleSet.value = { original: ruleSet, ruleSet: { ...ruleSet } }
  }

  const tagError = computed(() => {
    const tag = currentRuleSetTag.value.trim()
    if (!tag) return t('localRules.nameRequired')
    if (
      tag !== editingRuleSet.value?.original.tag &&
      ruleSets.value.some((set) => set.tag === tag)
    ) {
      return t('managed.setNameTaken')
    }
    return ''
  })

  // Remote rule sets are fetched server-side by sing-box. Restrict to http(s)
  // so the URL field can't be coerced into a file:// / gopher:// scheme.
  function validateRuleSetUrl(form: RuleSet): string | null {
    if (form.type === 'local') return form.path?.trim() ? null : t('localRules.pathRequired')
    if (form.type !== 'remote') return null
    if (!form.url || !form.url.trim()) return t('route.ruleSets.validation.urlRequired')
    try {
      const parsed = new URL(form.url)
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return t('route.ruleSets.validation.urlScheme')
      }
    } catch {
      return t('route.ruleSets.validation.urlInvalid')
    }
    return null
  }

  async function handleAddRuleSet() {
    if (blocked.value || tagError.value || saving.value) return
    const urlError = validateRuleSetUrl(ruleSetForm.value)
    if (urlError) {
      saveError.value = urlError
      toast.add({
        severity: 'error',
        summary: t('route.ruleSets.toast.validationError'),
        detail: urlError,
        life: 3000,
      })
      return
    }
    // Capture the tag before dialogVisible reset clears the form.
    const addedTag = ruleSetForm.value.tag.trim()
    saveError.value = ''
    saving.value = true
    try {
      await routeStore.addRuleSet(ruleSetPayload(ruleSetForm.value))
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.ruleSets.toast.added'),
        life: 3000,
      })
      dialogVisible.value = false
    } catch (err: any) {
      saveError.value =
        err.message === 'rule_set_changed'
          ? t('downloads.changed')
          : err.message || t('common.error')
      toast.add({
        severity: 'error',
        summary: t('common.error'),
        detail: err.message || t('route.ruleSets.toast.addFailed'),
        life: 3000,
      })
      return
    } finally {
      saving.value = false
    }

    // A rule set that nothing routes to does nothing, so offer the next step.
    // It hands off to the Routing Rules tab through the URL rather than opening
    // a second form here: the rule editor lives there, and a query parameter
    // keeps the two tabs from having to know about each other's internals.
    if (addedTag) {
      const wantRoute = await confirm({
        title: t('route.ruleSets.configurePrompt.title'),
        message: t('route.ruleSets.configurePrompt.message', { tag: addedTag }),
        confirmLabel: t('route.ruleSets.configurePrompt.confirm'),
        cancelLabel: t('route.ruleSets.configurePrompt.cancel'),
      })
      if (wantRoute) {
        router.push({ path: '/dashboard/route/rules', query: { rule_set: addedTag } })
      }
    }
  }

  async function handleUpdateRuleSet() {
    if (editingRuleSet.value && !blocked.value && !saving.value && !tagError.value) {
      const urlError = validateRuleSetUrl(editingRuleSet.value.ruleSet)
      if (urlError) {
        saveError.value = urlError
        toast.add({
          severity: 'error',
          summary: t('route.ruleSets.toast.validationError'),
          detail: urlError,
          life: 3000,
        })
        return
      }
      const { original, ruleSet } = editingRuleSet.value
      const payload = ruleSetPayload(ruleSet, original)
      saveError.value = ''
      saving.value = true
      try {
        await routeStore.updateRuleSet(original, payload, rename)
        toast.add({
          severity: 'success',
          summary: t('common.success'),
          detail: t('route.ruleSets.toast.updated'),
          life: 3000,
        })
        dialogVisible.value = false
      } catch (err: any) {
        saveError.value =
          err.message === 'rule_set_changed'
            ? t('downloads.changed')
            : err.message || t('common.error')
        toast.add({
          severity: 'error',
          summary: t('common.error'),
          detail: saveError.value,
          life: 3000,
        })
      } finally {
        saving.value = false
      }
    }
  }

  /**
   * Per-tag reference lookup backing the delete popovers.
   *
   * Deleting a rule set can cascade into route/DNS rules that reference it, and
   * the user needs to see that before confirming. The lookup used to run *before*
   * opening a modal; with an anchored popover the panel opens immediately, so it
   * now runs on open and the confirm button stays disabled until it settles.
   *
   * Keyed by tag because every row renders its own <PopConfirm>.
   */
  interface ReferenceInfo {
    loading: boolean
    /** True when rules reference this set, so the delete must clean them up. */
    cascade: boolean
    /** Human summary of what the cascade will change. Empty when not cascading. */
    details: string
  }

  const referenceInfo = ref<Record<string, ReferenceInfo>>({})

  const IDLE_REFERENCE: ReferenceInfo = { loading: false, cascade: false, details: '' }

  // Replaces the map rather than mutating it, per the project's immutability rule.
  function setReferenceInfo(tag: string, info: ReferenceInfo) {
    referenceInfo.value = { ...referenceInfo.value, [tag]: info }
  }

  async function loadRuleSetReferences(tag: string) {
    setReferenceInfo(tag, { ...IDLE_REFERENCE, loading: true })
    try {
      const { data } = await routeService.getRuleSetReferences(tag)
      const refs = data.references || []
      if (!refs.length) {
        setReferenceInfo(tag, IDLE_REFERENCE)
        return
      }
      setReferenceInfo(tag, {
        loading: false,
        cascade: true,
        // `cascade.details` deliberately omits the tag — PopConfirm already shows
        // it as its own chip, so repeating it here would just be noise.
        details: t('route.ruleSets.cascade.details', {
          routeCount: data.route_count,
          dnsCount: data.dns_count,
          stripCount: refs.filter((r) => r.action === 'strip').length,
          deleteCount: refs.filter((r) => r.action === 'delete').length,
        }),
      })
    } catch {
      // Reference lookup failed — fall back to a plain, non-cascading delete
      // rather than blocking the user on a diagnostic call.
      setReferenceInfo(tag, IDLE_REFERENCE)
    }
  }

  // Confirmation already happened in the row's <PopConfirm>.
  async function handleDeleteRuleSet(tag: string) {
    const cascade = referenceInfo.value[tag]?.cascade ?? false

    try {
      await routeStore.deleteRuleSet(tag, { cascade })
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.ruleSets.toast.deleted'),
        life: 3000,
      })
    } catch (err: any) {
      toast.add({
        severity: 'error',
        summary: t('common.error'),
        detail: err.message || t('route.ruleSets.toast.deleteFailed'),
        life: 3000,
      })
    }
  }

  // A connection's "matched rule" links here with the rule set's tag.
  const { isFocused } = useFocusTarget(() => ruleSets.value.length > 0)

  // Load data on mount
  onMounted(() => {
    routeStore.fetchRuleSets()
    // Failure is non-fatal: the detour picker degrades to just the "default"
    // entry rather than blocking rule-set editing entirely.
    catalog.fetchOutbounds().catch(() => undefined)
  })

  return {
    t,
    routeStore,
    ruleSets,
    loading,
    showAddRuleSetDialog,
    saving,
    tagError,
    editingRuleSet,
    localEditor,
    localSavedMessage,
    currentRuleSetPath,
    localSaved,
    typeOptions,
    currentRuleSetTag,
    currentRuleSetType,
    currentRuleSetUrl,
    modern,
    waitingForProfile,
    clientBusy,
    saveError,
    clientBlocked,
    blocked,
    currentDraft,
    currentRuleSetDownloadDetour,
    detourOptions,
    detourWarning,
    currentRuleSetUpdateInterval,
    dialogVisible,
    startEditRuleSet,
    handleAddRuleSet,
    handleUpdateRuleSet,
    referenceInfo,
    loadRuleSetReferences,
    handleDeleteRuleSet,
    isFocused,
  }
}
