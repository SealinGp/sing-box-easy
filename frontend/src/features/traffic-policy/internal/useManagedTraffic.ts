import { usePolicyRecovery } from './usePolicyRecovery'
import { ApiError, Code } from '../../../shared/runtime/envelope'
import { activation } from '../../../shared/config/activation'
import { saveOnce } from '../saveOnce'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePolicyLinks } from './usePolicyLinks'
import { beginHandoff, prepareHandoff, verifyHandoff, type PolicyHandoff } from '../policyHandoff'
import { useRoute } from 'vue-router'
import Select from '../../../shared/ui/volt/Select.vue'
import Popover from '../../../shared/ui/volt/Popover.vue'
import {
  trafficPolicyService as service,
  type ManagedSnapshot,
  type ManagedGroup,
  type ManagedPolicy,
  type ManagedCommand,
  type ManagedPlan,
} from '../client'
import { readDNSRuleDraft, writeDNSRuleDraft } from '../../../shared/config/dnsRuleDraft'
import {
  observedSetKinds,
  onlyAddedRuleSets,
  refreshResolverCatalog,
} from '../managedResolverCatalog'
import { managedPolicyDraft } from '../managedPolicyDraft'
import { matchValues } from '../trafficPolicyConfig'

export function useManagedTraffic() {
  const { t } = useI18n()
  const route = useRoute()
  const groupsPage = computed(() => route.path.includes('/dns/'))
  const snapshot = ref<ManagedSnapshot>()
  const loading = ref(true),
    busy = ref(false),
    error = ref(''),
    feedback = ref('')
  const feedbackPolicyId = ref<string | null>(null)
  const handoff = ref<PolicyHandoff>()
  const policy = ref<ManagedPolicy | null>(null)
  const conditions = ref<{ kind: string; value: string }[]>([])
  const plan = ref<ManagedPlan | null>(null)
  const panelOpen = ref(false)
  const panel = ref<InstanceType<typeof Popover>>()
  const panelKind = ref<'group' | 'deleteGroup' | 'policyAction'>('group')
  const inlineGroupId = ref<string>()
  const groupDraft = ref<ManagedGroup>()
  const targetGroup = ref<ManagedGroup>()
  const targetPolicy = ref<ManagedPolicy>()
  const replacement = ref('')
  const creatingReplacement = ref(false)
  const replacementSearch = ref('')
  const replacementSelect = ref<InstanceType<typeof Select>>()
  const quick = ref(false),
    dnsSearch = ref('')
  const dnsAnchor = ref<HTMLElement>()
  const dnsSelect = ref<InstanceType<typeof Select>>()
  const dnsChoice = computed({
    get: () =>
      policy.value?.group_id ||
      (policy.value?.dns_server ? 'server:' + policy.value.dns_server : 'unchanged'),
    set: (value: string) => {
      if (!policy.value) return
      policy.value.group_id = value === 'unchanged' || value.startsWith('server:') ? '' : value
      policy.value.dns_server = value.startsWith('server:') ? value.slice(7) : ''
      policy.value.timeout ??= 3
      policy.value.fallback ??= 'strict'
    },
  })
  const dependencies = computed(
    () => snapshot.value?.policies.filter((p) => p.group_id === targetGroup.value?.id) ?? [],
  )
  const missingServers = (g: ManagedGroup) =>
    g.servers.filter((tag) => !snapshot.value?.servers.includes(tag))
  const serialized = (v: unknown) => JSON.stringify(v, null, 2)
  const recovery = usePolicyRecovery(
    snapshot,
    policy,
    conditions,
    handoff,
    busy,
    error,
    feedback,
    clearPlan,
  )
  const { fail, sections, reason, conflicts } = recovery
  const uncertain = ref(false)
  async function refresh(keep?: boolean) {
    if (busy.value || reading.value || panelOpen.value || inlineGroupId.value || plan.value) return
    if (policy.value) return recovery.refresh(keep)
    busy.value = true
    try {
      await load()
    } finally {
      busy.value = false
    }
  }
  const loadingServers = ref(false)
  let catalogRequest = 0
  async function refreshGroupServers() {
    const previous = snapshot.value
    if (!previous) return
    const request = ++catalogRequest
    loadingServers.value = true
    try {
      const latest = await service.list()
      if (request === catalogRequest && snapshot.value === previous) {
        snapshot.value = refreshResolverCatalog(previous, latest)
      }
    } catch (e) {
      if (request === catalogRequest) fail(e)
    } finally {
      if (request === catalogRequest) loadingServers.value = false
    }
  }
  async function load() {
    catalogRequest++
    loadingServers.value = false
    try {
      const current = await service.list()
      snapshot.value = current
      error.value = ''
      return current
    } catch (e) {
      fail(e)
    } finally {
      loading.value = false
    }
  }
  let previewGeneration = 0
  function cancelPolicy() {
    feedback.value = ''
    policy.value = null
    handoff.value = undefined
    clearPlan()
  }
  function previewGroup(group: ManagedGroup) {
    groupDraft.value = group
    void preview({ action: 'save_group', group })
  }
  function clearPlan() {
    recovery.reset()
    uncertain.value = false
    previewGeneration++
    plan.value = null
    error.value = ''
  }
  watch([policy, conditions, handoff], clearPlan, { deep: true })
  function startHandoff(tag: string, original?: ManagedPolicy) {
    const result = beginHandoff(snapshot.value!, tag, original)
    feedback.value = ''
    feedbackPolicyId.value = null
    dnsSearch.value = ''
    handoff.value = result.handoff
    policy.value = result.draft
    conditions.value = []
    clearPlan()
  }
  function separate() {
    if (!handoff.value || !policy.value) return
    const outbound = policy.value.outbound
    startHandoff(handoff.value.tag)
    policy.value!.outbound = outbound
    if (handoff.value.decision !== 'ip') handoff.value.decision = 'specific'
  }
  watch(
    [
      () => handoff.value?.row,
      () => policy.value?.outbound,
      () =>
        JSON.stringify([
          snapshot.value?.dns_default,
          snapshot.value?.dns_paths,
          snapshot.value?.dns_rcodes,
          snapshot.value?.dns_rules,
        ]),
    ],
    () => {
      if (handoff.value?.decision === 'fallback') handoff.value.decision = ''
    },
  )
  function openPolicy(p?: ManagedPolicy) {
    if (busy.value) return
    dnsSearch.value = ''
    clearPlan()
    feedback.value = ''
    feedbackPolicyId.value = null
    policy.value = p
      ? managedPolicyDraft(p, snapshot.value!)
      : {
          id: '',
          name: '',
          group_id: '',
          outbound: snapshot.value?.outbounds[0] ?? '',
          mode: 'or',
          conditions: [],
          route_index: snapshot.value?.route_rules.length ?? 0,
          dns_index: snapshot.value?.dns_rules.length ?? 0,
        }
    if (policy.value.dns_match) policy.value.dns_match = readDNSRuleDraft(policy.value.dns_match)
    conditions.value = p
      ? p.conditions.map((c) => ({ kind: c.kind, value: c.values.join('\n') }))
      : [{ kind: 'domain_suffix', value: '' }]
  }
  function openGroup(event: Event, g?: ManagedGroup, isQuick = false) {
    if (busy.value || reading.value) return
    clearPlan()
    quick.value = isQuick
    groupDraft.value = g
      ? JSON.parse(JSON.stringify(g))
      : {
          id: '',
          name: isQuick ? dnsSearch.value.trim() : '',
          servers: [],
          timeout: 3,
          fallback: 'strict',
        }
    if (g && groupsPage.value && !isQuick) {
      feedback.value = ''
      inlineGroupId.value = g.id
      return
    }
    panelKind.value = 'group'
    panelOpen.value = true
    panel.value?.showAt((isQuick ? dnsAnchor.value : event.currentTarget) as HTMLElement)
  }
  async function quickGroup(event: Event) {
    const name = dnsSearch.value.trim()
    await dnsSelect.value?.hideAndWait()
    openGroup(event, undefined, true)
    if (groupDraft.value) groupDraft.value.name = name
  }
  async function createReplacement() {
    const name = replacementSearch.value.trim()
    await replacementSelect.value?.hideAndWait()
    clearPlan()
    creatingReplacement.value = true
    quick.value = false
    groupDraft.value = { id: '', name, servers: [], timeout: 3, fallback: 'strict' }
    panelKind.value = 'group'
  }
  function cancelGroup() {
    if (inlineGroupId.value) {
      inlineGroupId.value = undefined
      groupDraft.value = undefined
      clearPlan()
    } else if (creatingReplacement.value) {
      creatingReplacement.value = false
      panelKind.value = 'deleteGroup'
      clearPlan()
    } else {
      panel.value?.hide()
    }
  }
  function deleteGroup(event: Event, g: ManagedGroup) {
    creatingReplacement.value = false
    replacementSearch.value = ''

    clearPlan()
    quick.value = false
    targetGroup.value = g
    replacement.value = ''
    panelKind.value = 'deleteGroup'
    panelOpen.value = true
    panel.value?.showAt(event.currentTarget as HTMLElement)
  }
  function policyAction(event: Event, p: ManagedPolicy) {
    clearPlan()
    targetPolicy.value = p
    panelKind.value = 'policyAction'
    panelOpen.value = true
    panel.value?.showAt(event.currentTarget as HTMLElement)
  }
  async function refreshDraft(expected?: Record<string, string>) {
    const previous = snapshot.value
    if (!previous || !policy.value) return
    const latest = await service.list()
    if (snapshot.value !== previous) return
    if (onlyAddedRuleSets(previous, latest)) {
      snapshot.value = latest
      return
    }
    if (latest.revision !== previous.revision)
      throw new ApiError(Code.Conflict, '', { reason: 'revision_changed' })
    const tags = new Set(Object.keys(expected ?? {}))
    if (handoff.value) tags.add(handoff.value.tag)
    for (const tag of tags) {
      if (latest.set_kinds?.[tag] === previous.set_kinds?.[tag]) continue
      if (handoff.value) throw new ApiError(Code.Conflict, '', { reason: 'rule_set_changed' })
      // The document is unchanged. Keep the draft and expose the latest
      // DNS controls before the user requests a new preview.
      snapshot.value = latest
      throw new Error(t('managed.guide.setChanged'))
    }
  }
  async function preview(command: ManagedCommand) {
    busy.value = true
    clearPlan()
    try {
      const generation = previewGeneration
      if (command.action === 'save_policy' && command.policy && snapshot.value) {
        command = {
          ...command,
          expected_set_kinds: observedSetKinds(command.policy, snapshot.value),
        }
      }
      if (policy.value) await refreshDraft(command.expected_set_kinds)
      if (generation !== previewGeneration) return
      const result = await service.plan({ ...command, revision: snapshot.value?.revision })
      if (generation !== previewGeneration) return
      if (
        command.action === 'save_policy' &&
        handoff.value &&
        (!result.command.policy ||
          !snapshot.value ||
          !verifyHandoff(handoff.value, result.command.policy, snapshot.value))
      ) {
        error.value = t('managed.guide.changedScope')
        return
      }
      plan.value = result
    } catch (e) {
      fail(e)
    } finally {
      busy.value = false
    }
  }
  const routeOnly = computed(
    () =>
      new Set([...(snapshot.value?.ip_only_sets ?? []), ...(policy.value?.route_only_sets ?? [])]),
  )
  const needsDNS = computed(() =>
    conditions.value.some(
      (c) =>
        c.kind !== 'ip_cidr' &&
        (c.kind !== 'rule_set' || matchValues(c.value).some((tag) => !routeOnly.value.has(tag))),
    ),
  )
  async function previewPolicy() {
    if (!policy.value) return
    if (handoff.value && snapshot.value) {
      const result = prepareHandoff(handoff.value, policy.value, snapshot.value)
      if ('issue' in result) {
        error.value = t('managed.guide.' + result.issue)
        return
      }
      return preview({
        action: 'save_policy',
        policy: result.policy,
      })
    }
    await preview({
      action: 'save_policy',
      policy: {
        ...policy.value,
        dns_match: policy.value.dns_match ? writeDNSRuleDraft(policy.value.dns_match) : undefined,
        group_id: policy.value.dns_match || needsDNS.value ? policy.value.group_id : '',
        dns_server: policy.value.dns_match || needsDNS.value ? policy.value.dns_server : '',
        route_index: Number(policy.value.route_index),
        dns_index: Number(policy.value.dns_index),
        timeout: Number(policy.value.timeout || 3),
        conditions: conditions.value.map((c) => ({
          kind: c.kind,
          values: matchValues(c.value),
        })),
      },
    })
  }
  async function commit() {
    if (!plan.value || busy.value) return
    const submitted = plan.value
    busy.value = true
    error.value = ''
    const command = plan.value.command
    const creatingPolicy = command.action === 'save_policy' && !policy.value?.id
    try {
      const receipt = await saveOnce(service, submitted, uncertain.value)
      if (!receipt.saved) {
        uncertain.value = true
        error.value = t(receipt.recovery ? 'managed.guide.recovery' : 'managed.ux.retry')
        return
      }
      const saved = t(receipt.label)
      if (receipt.snapshot) snapshot.value = receipt.snapshot
      else await load()
      uncertain.value = false
      void activation.refresh(true)
      if (command.action === 'save_group' && quick.value && policy.value) {
        policy.value.group_id = command.group!.id
        policy.value.dns_server = ''
      }
      if (command.action === 'save_group' && creatingReplacement.value) {
        replacement.value = command.group!.id
        creatingReplacement.value = false
        panelKind.value = 'deleteGroup'
        plan.value = null
        feedback.value = saved
        return
      }
      if (command.action === 'save_group' && inlineGroupId.value) {
        inlineGroupId.value = undefined
        groupDraft.value = undefined
      }
      if (command.action === 'save_policy') cancelPolicy()
      plan.value = null
      panel.value?.hide()
      feedbackPolicyId.value =
        command.action === 'save_policy' && !creatingPolicy ? command.policy!.id : null
      feedback.value = saved
    } catch (e) {
      fail(e)
      plan.value = null
    } finally {
      busy.value = false
    }
  }
  function panelClosed() {
    uncertain.value = false
    panelOpen.value = false
    plan.value = null
    error.value = ''
    if (quick.value) dnsAnchor.value?.querySelector<HTMLElement>('[role="combobox"]')?.focus()
  }
  const { pending, issue, reading, resume, dismiss } = usePolicyLinks({
    load,
    occupied: () =>
      !!(policy.value || busy.value || panelOpen.value || plan.value || inlineGroupId.value),
    edit: openPolicy,
    begin: startHandoff,
  })
  return {
    reason,
    sections,
    conflicts,
    uncertain,
    pending,
    issue,
    reading,
    resume,
    dismiss,
    handoff,
    separate,
    groupsPage,
    snapshot,
    loading,
    busy,
    error,
    feedbackPolicyId,
    feedback,
    policy,
    conditions,
    plan,
    panelOpen,
    panel,
    panelKind,
    groupDraft,
    inlineGroupId,
    targetGroup,
    targetPolicy,
    replacement,
    replacementSearch,
    replacementSelect,
    dnsSearch,
    dnsAnchor,
    dnsSelect,
    dnsChoice,
    dependencies,
    missingServers,
    loadingServers,
    refreshGroupServers,
    serialized,
    refresh,
    cancelPolicy,
    previewGroup,
    clearPlan,
    openPolicy,
    openGroup,
    quickGroup,
    createReplacement,
    cancelGroup,
    deleteGroup,
    policyAction,
    preview,
    previewPolicy,
    commit,
    panelClosed,
  }
}
