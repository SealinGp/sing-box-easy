import { useConfigCatalog } from '../../../shared/config/catalog'
import { configSnapshot } from '../../../shared/config/configSnapshot'
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToast } from 'primevue'
import { useRoute, useRouter } from 'vue-router'
import { normalizeRouteRule, copyRouteRule } from './routeRuleDraft'
import {
  ROUTE_RULE_ACTION_TYPE_NAMES,
  applyActionDefaults,
  pruneForeignFields,
  resolveRouteRuleActionFields,
  routeRuleForVersion,
  retiredRouteAction,
  validateRouteRuleAction,
  isTerminalAction,
  type RouteRuleActionTypeName,
} from '../../../schemas/routeRuleActionFields'
import type { RouteRule } from '../../../shared/config/routeConfig'
import type { CoreInfo } from '../../../shared/config/coreInfo'
import { routeService } from '../client'
import { getCoreInfo } from '../../../shared/config/readCoreInfo'
import { useDragReorder } from '../../../shared/ui/useDragReorder'
import { routeRuleOutcome } from '../../../shared/config/rules/routeRulePresentation'

import { useSingBoxVersion } from '../../../shared/system/useSingBoxVersion'

export function useRoutingRules() {
  const { singBoxVersion } = useSingBoxVersion()
  const toast = useToast()
  const { t } = useI18n()
  const snapshot = configSnapshot(() => t('nav.stalePage'))

  // Local state
  const loading = ref(false)
  const submitting = ref(false)
  const formError = ref('')
  const rules = ref<RouteRule[]>([])
  const catalog = useConfigCatalog()
  const { outbounds, endpoints, outboundsLoading } = catalog

  /**
   * What the installed sing-box can decode, from `GET /core` — computed on the
   * backend by `core.CapabilitiesForCoreVersion`. Gates source_mac_address /
   * source_hostname (1.14+). `undefined` until loaded, or when the backend
   * predates /core; the matchers editor then withholds the gated fields.
   */
  const coreCapabilities = ref<CoreInfo['capabilities'] | undefined>(undefined)

  async function fetchCoreCapabilities() {
    try {
      const { data } = await getCoreInfo()
      coreCapabilities.value = data.capabilities
    } catch (err) {
      // Non-fatal: the gated matchers stay hidden, everything else works.
      console.error('Failed to fetch core capabilities:', err)
    }
  }

  // State for dialog
  const showAddRuleDialog = ref(false)
  const editingRule = ref<{ index: number; rule: RouteRule } | null>(null)

  // Add opens the full form directly.
  //
  // There used to be a guided wizard in front of it (pick one match type, then an
  // action, then an outbound), with the full form demoted to an "Advanced
  // options" link. It could only ever express a fraction of a route rule — one
  // match type, two of the seven actions, no context matchers — so any real rule
  // meant starting in the wizard and leaving it, and the extra hop bought
  // nothing. The form itself already states the WHEN/THEN structure the wizard
  // was there to teach.
  function openAddDialog() {
    matchersKey.value++
    showAddRuleDialog.value = true
  }

  // Bumped on every dialog open; used as the matchers block's :key so it remounts
  // and re-derives which matching style this rule uses. Without it, reopening the
  // Add dialog would inherit the collapse state left behind by the previous rule.
  const matchersKey = ref(0)

  // Form data
  const ruleForm = ref<RouteRule>({ action: 'route', outbound: '' })

  // Fetch data
  const fetchRouteRules = async () => {
    loading.value = true
    try {
      const { data } = await routeService.getRouteRules()
      rules.value = (data.rules || []).map(normalizeRouteRule)
      snapshot.remember(data.rules || [])
      reorder.syncKeys(rules.value.length)
    } catch (err: any) {
      toast.add({
        severity: 'error',
        summary: t('common.error'),
        detail: err.message || t('route.rules.toast.fetchFailed'),
        life: 3000,
      })
    } finally {
      loading.value = false
    }
  }

  // Handlers
  const handleAddRule = async (rule: RouteRule) => {
    if (submitting.value) return
    submitting.value = true
    formError.value = ''
    try {
      await routeService.addRouteRule(rule)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.rules.toast.added'),
        life: 3000,
      })
      await fetchRouteRules()
      showAddRuleDialog.value = false
      ruleForm.value = { action: 'route', outbound: '' }
    } catch (err: any) {
      formError.value = err.message || t('route.rules.toast.addFailed')
    } finally {
      submitting.value = false
    }
  }

  const handleEditRule = async (index: number, rule: RouteRule) => {
    if (submitting.value) return
    submitting.value = true
    formError.value = ''
    try {
      snapshot.assertCurrent((await routeService.getRouteRules()).data.rules || [])
      await routeService.updateRouteRule(index, rule)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.rules.toast.updated'),
        life: 3000,
      })
      await fetchRouteRules()
      editingRule.value = null
    } catch (err: any) {
      formError.value = err.message || t('route.rules.toast.updateFailed')
    } finally {
      submitting.value = false
    }
  }

  // Confirmation happens inline, in the <PopConfirm> inside RoutingRuleItem —
  // anchored to the row so the user can see which rule they are deleting. By the
  // time this fires the user has already confirmed.
  const handleDeleteRule = async (index: number) => {
    loading.value = true
    try {
      snapshot.assertCurrent((await routeService.getRouteRules()).data.rules || [])
      await routeService.deleteRouteRule(index)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.rules.toast.deleted'),
        life: 3000,
      })
      await fetchRouteRules()
    } catch (err: any) {
      toast.add({
        severity: 'error',
        summary: t('common.error'),
        detail: err.message || t('route.rules.toast.deleteFailed'),
        life: 3000,
      })
    } finally {
      loading.value = false
    }
  }

  // Options
  // Derived from the generated inventory rather than hand-listed, so it cannot
  // drift from what the registry can build. The old list was missing `direct`
  // entirely. Labels fall back to the action's own name.
  const ACTION_LABEL_KEYS: Record<string, string> = {
    route: 'route.rules.actions.route',
    'route-options': 'route.rules.actions.routeOptions',
    direct: 'route.rules.actions.direct',
    reject: 'route.rules.actions.reject',
    'hijack-dns': 'route.rules.actions.hijackDns',
    sniff: 'route.rules.actions.sniff',
    resolve: 'route.rules.actions.resolve',
  }

  const actionOptions = computed(() =>
    ROUTE_RULE_ACTION_TYPE_NAMES.filter(
      (value) => value === currentAction.value || !retiredRouteAction(value, singBoxVersion.value),
    ).map((value) => ({
      value,
      label: ACTION_LABEL_KEYS[value] ? t(ACTION_LABEL_KEYS[value]!) : value,
    })),
  )

  // Computed properties for v-model
  // The rule currently being edited (existing rule) or composed (add form). The
  // common-matcher fields are delegated to <RouteRuleMatchers v-model="activeRule">,
  // which updates immutably; the setter reassigns the underlying object so the
  // parent's action-specific computeds keep reading fresh state.
  const activeRule = computed<RouteRule>({
    get: () => {
      const draft = editingRule.value?.rule ?? ruleForm.value
      return routeRuleForVersion(
        draft as Record<string, unknown>,
        singBoxVersion.value,
      ) as RouteRule
    },
    set: (val) => {
      if (editingRule.value) {
        editingRule.value.rule = val
      } else {
        ruleForm.value = val
      }
    },
  })

  // Per the sing-box docs, `action` defaults to "route" when omitted. We surface
  // that default in the UI (the Select shows "Route" and the route/outbound field
  // renders) but DO NOT write it back into the rule: a rule that omitted `action`
  // keeps omitting it on save, and `actionIsDefaulted` stays true so the hint shows.
  const ACTION_DEFAULT = 'route'

  // Effective action — drives which action-specific fields are shown. Falls back
  // to the "route" default so an action-less rule still renders its outbound field.
  const currentAction = computed(
    () =>
      (editingRule.value ? editingRule.value.rule.action : ruleForm.value.action) || ACTION_DEFAULT,
  )

  // True when the rule has no explicit `action` (i.e. it relies on the "route"
  // default). Clears once the user picks an action, which hides the hint.
  const actionIsDefaulted = computed(() => {
    const raw = editingRule.value ? editingRule.value.rule.action : ruleForm.value.action
    return !raw
  })

  /**
   * The action driving the schema. An omitted `action` means "route".
   *
   * Kept separate from `currentRuleAction` above, which is what the Select writes:
   * that one must NOT persist the default, so a rule that omitted `action` keeps
   * omitting it and `actionIsDefaulted` stays true.
   */
  const actionRetired = computed(() =>
    retiredRouteAction(currentAction.value, singBoxVersion.value),
  )
  const actionFields = computed(() =>
    resolveRouteRuleActionFields(currentAction.value, singBoxVersion.value),
  )

  /**
   * The rule as a plain record, for the schema editor.
   *
   * `SchemaFieldsEditor` replaces the whole object with an immutable spread that
   * touches only the keys it renders, so it composes with RouteRuleMatchers'
   * three editors and with the action Select without any of them stepping on
   * each other.
   */
  const actionRecord = computed<Record<string, unknown>>({
    get: () => activeRule.value as Record<string, unknown>,
    set: (v) => {
      activeRule.value = v as RouteRule
    },
  })

  /**
   * Switching the action prunes the previous one's fields and seeds the new one's
   * defaults.
   *
   * There was no handler here at all before, and no pruning anywhere on the route
   * path — no allowlist, no denylist. The form seeds `{action:'route', outbound:''}`,
   * so picking another action shipped the previous one's fields. Reproduced
   * against a running panel:
   *
   *   {"action":"reject","outbound":"direct"}   -> 200, outbound SILENTLY DROPPED
   *   {"action":"sniff","outbound":"direct",…}  -> 400 unknown field "outbound"
   *
   * Silent data loss or a hard error depending on the combination.
   * `pruneForeignFields` removes only keys another action owns, so all 37
   * matchers — and `type`/`mode`/`rules` on a logical rule — survive untouched.
   */
  function changeAction(action: RouteRuleActionTypeName) {
    if (retiredRouteAction(action, singBoxVersion.value)) return
    const pruned = pruneForeignFields(activeRule.value as Record<string, unknown>, action)
    activeRule.value = applyActionDefaults(pruned, action) as RouteRule
  }

  /**
   * The outcome, as a phrase, for the flow preview.
   *
   * Each action names the field that carries its result, so `route` reads as the
   * outbound rather than as the word "route".
   */
  const flowOutcome = computed(() => routeRuleOutcome(activeRule.value, t))

  /** Only route/reject/hijack-dns stop matching — route.go:478-484. */
  const flowContinues = computed(() => !isTerminalAction(currentAction.value))

  /**
   * Tags the editor can offer for a routing target.
   * Endpoints count: `"outbound": "tparts-endpoint"` naming a wireguard endpoint
   * is a working rule, and leaving them out rejected it as unknown on save.
   */
  const knownOutboundTags = computed(() =>
    [...outbounds.value.map((o) => o.tag || ''), ...endpoints.value.map((e) => e.tag)].filter(
      Boolean,
    ),
  )

  const dialogVisible = computed({
    get: () => showAddRuleDialog.value || !!editingRule.value,
    set: (val) => {
      if (!val) {
        showAddRuleDialog.value = false
        editingRule.value = null
        ruleForm.value = { action: 'route', outbound: '' }
      }
    },
  })

  watch(dialogVisible, (visible) => {
    if (!visible) return
    formError.value = ''
    // Applying node rules can rebuild Selector groups while this page is open.
    // Refresh the same store used by the picker and by save validation.
    void catalog.fetchOutbounds().catch((err: unknown) => {
      if (dialogVisible.value)
        formError.value = err instanceof Error ? err.message : t('common.error')
    })
  })

  // Functions
  function startEditRule(index: number, rule: RouteRule) {
    // Ensure add dialog is closed
    showAddRuleDialog.value = false

    const ruleCopy = copyRouteRule(rule)

    matchersKey.value++
    editingRule.value = { index, rule: ruleCopy }
  }

  /**
   * Validate locally before passing the draft to the installed core.
   *
   * Returns false and shows the reason when the rule cannot be saved.
   */
  function guardAction(rule: RouteRule): boolean {
    if (retiredRouteAction(rule.action ?? 'route', singBoxVersion.value)) return false
    if (outboundsLoading.value && (rule.action || 'route') === 'route') return false
    const invalid = validateRouteRuleAction(
      rule as Record<string, unknown>,
      knownOutboundTags.value,
    )
    if (!invalid) return true

    formError.value = t(invalid)
    return false
  }

  function submitAddRule() {
    if (submitting.value) return
    formError.value = ''
    if (!guardAction(activeRule.value)) return
    handleAddRule(activeRule.value)
  }

  function submitUpdateRule() {
    if (submitting.value) return
    formError.value = ''
    if (!editingRule.value) return
    if (!guardAction(activeRule.value)) return
    handleEditRule(editingRule.value.index, activeRule.value)
  }

  function submitDeleteRule(index: number) {
    handleDeleteRule(index)
  }

  /* ── Reorder ────────────────────────────────────────────────────────────────
   *
   * All the drag mechanics live in `useDragReorder` — the same composable drives
   * the DNS rules table. This file only supplies what is specific to route
   * rules: how a permutation is sent, and what to say about it.
   */
  const reorder = useDragReorder(rules, persistOrder)

  /**
   * Sends the permutation. The list already shows the result, so this only has
   * to handle the failure: refetch, which restores whatever the config actually
   * says rather than leaving the rows lying about it.
   */
  async function persistOrder(order: number[]) {
    try {
      snapshot.assertCurrent((await routeService.getRouteRules()).data.rules || [])
      await routeService.reorderRouteRules(order)
      snapshot.remember((await routeService.getRouteRules()).data.rules || [])
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('route.rules.toast.reordered'),
        life: 2000,
      })
    } catch (err: any) {
      toast.add({
        severity: 'error',
        summary: t('common.error'),
        detail: err.message || t('route.rules.toast.reorderFailed'),
        life: 3000,
      })
      await fetchRouteRules()
      throw err
    }
  }

  /**
   * `?rule_set=<tag>` opens the Add form pre-filled with that rule set.
   *
   * The handoff from the Rule Sets tab ("route this set now?"). It goes through
   * the URL because the two tabs are separate routes — a shared store or an event
   * bus would couple them for one hop — and the query is stripped immediately so
   * a reload does not reopen a dialog the operator already dealt with.
   */
  const currentRoute = useRoute()
  const router = useRouter()

  function consumeSeedFromQuery() {
    const seed = currentRoute.query.rule_set
    const tag = Array.isArray(seed) ? seed[0] : seed
    if (typeof tag !== 'string' || !tag) return

    ruleForm.value = { action: 'route', outbound: '', rule_set: [tag] }
    matchersKey.value++
    showAddRuleDialog.value = true

    const { rule_set: _dropped, ...rest } = currentRoute.query
    router.replace({ path: currentRoute.path, query: rest })
  }

  // Load data on mount
  onMounted(() => {
    fetchRouteRules()
    fetchCoreCapabilities()
    consumeSeedFromQuery()
  })
  return {
    loading,
    submitting,
    formError,
    outboundsLoading,
    rules,
    coreCapabilities,
    editingRule,
    matchersKey,
    activeRule,
    currentAction,
    actionRetired,
    actionOptions,
    actionIsDefaulted,
    actionFields,
    actionRecord,
    flowOutcome,
    flowContinues,
    dialogVisible,
    reorder,
    openAddDialog,
    startEditRule,
    submitDeleteRule,
    submitUpdateRule,
    submitAddRule,
    changeAction,
    fetchRouteRules,
  }
}
