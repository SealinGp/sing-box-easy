import { useI18n } from 'vue-i18n'
import { createDNSResponsePrefix } from '../features/traffic-policy/dnsResponseTag'
import { computed, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import Select from '../shared/ui/volt/Select.vue'
import Popover from '../shared/ui/volt/Popover.vue'
import {
  buildTrafficPolicyConfig,
  matchValues,
} from '../features/traffic-policy/trafficPolicyConfig'
import type { ManagedGroup } from '../features/traffic-policy/managedGroup'

export function useTrafficPolicyPreview(
  props: { groups: ManagedGroup[] },
  emit: { (event: 'manageGroups'): void; (event: 'groupCreated', group: ManagedGroup): void },
) {
  const { t } = useI18n()

  type Condition = { id: number; kind: string; value: string }
  const kinds = [
    {
      get label() {
        return t('lab.domainSuffix')
      },
      value: 'domain_suffix',
    },
    {
      get label() {
        return t('lab.exactDomain')
      },
      value: 'domain',
    },
    {
      get label() {
        return t('lab.ruleSet')
      },
      value: 'rule_set',
    },
    {
      get label() {
        return t('lab.ipRange')
      },
      value: 'ip_cidr',
    },
  ]
  const profiles = computed(() => [
    ...props.groups
      .filter((g) => !g.drift)
      .map((g) => ({
        label: t('lab.parallelGroupName', { name: g.name }),
        value: g.id,
        servers: g.servers,
        get path() {
          return t('lab.pathsConfiguredOnEachResolver')
        },
        timeout: t('lab.seconds', { n: g.timeout }),
      })),
    {
      get label() {
        return t('lab.googledotSingleServer')
      },
      value: 'google',
      servers: ['GoogleDoT'],
      get path() {
        return t('lab.viaAutoSelect')
      },
      get timeout() {
        return t('lab.5Seconds')
      },
    },
    {
      get label() {
        return t('lab.leaveDnsUnchanged')
      },
      value: 'unchanged',
      servers: [],
      get path() {
        return t('lab.existingDnsRules')
      },
      timeout: '',
    },
  ])
  const dnsSelect = ref<InstanceType<typeof Select>>()
  const dnsSearch = ref('')
  const groupPopover = ref<InstanceType<typeof Popover>>()
  const groupPopoverOpen = ref(false)
  const newGroup = ref<ManagedGroup>({
    id: '',
    name: '',
    servers: [],
    timeout: 3,
    fallback: 'strict',
  })
  let groupSaved = false
  async function showGroupPopover(event: Event) {
    await openGroupForm(event.currentTarget as HTMLElement, '')
  }
  function dnsSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Tab' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      document.getElementById('dns-create-option')?.focus()
    }
  }
  function dnsCreateKeydown(event: KeyboardEvent) {
    if (event.key === 'Tab' && event.shiftKey) {
      event.preventDefault()
      document.getElementById('policy-dns-search')?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dnsSelect.value?.hide()
      document.getElementById('policy-dns')?.focus()
    }
  }
  async function createFromDNSSearch() {
    const name = dnsSearch.value.trim()
    const anchor = document.getElementById('policy-dns')
    await dnsSelect.value?.hideAndWait()
    if (anchor) await openGroupForm(anchor, name)
  }
  async function openGroupForm(anchor: HTMLElement, name: string) {
    newGroup.value = { id: crypto.randomUUID(), name, servers: [], timeout: 3, fallback: 'strict' }
    groupSaved = false
    await nextTick()
    groupPopover.value?.showAt(anchor)
  }
  async function saveQuickGroup(group: ManagedGroup) {
    emit('groupCreated', group)
    await nextTick()
    dns.value = group.id
    groupSaved = true
    groupPopover.value?.hide()
  }
  function groupPopoverHidden() {
    groupPopoverOpen.value = false
    if (groupSaved) {
      nextTick(() => document.getElementById('policy-dns')?.focus({ preventScroll: true }))
      groupSaved = false
    }
  }
  const previewView = ref<'summary' | 'config'>('summary')
  const open = ref(false)
  const conditions = ref<Condition[]>([{ id: 1, kind: 'domain_suffix', value: 'xx.com' }])
  const sequence = ref(1)
  const mode = ref('or')
  const outbound = ref('Auto-select')
  const dns = ref('unchanged')
  const fallback = ref('strict')
  watch(dns, (id) => {
    const group = props.groups.find((g) => g.id === id)
    if (group) fallback.value = group.fallback
  })
  watch(profiles, (options) => {
    if (!options.some((p) => p.value === dns.value)) dns.value = 'unchanged'
  })
  async function useGroup(id: string) {
    dns.value = id
    if (!open.value) await start()
    else await nextTick()
    editor.value?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  async function returnToDNS() {
    await nextTick()
    const field = document.getElementById('policy-dns')
    field?.scrollIntoView({ block: 'center', behavior: 'instant' })
    field?.focus({ preventScroll: true })
  }

  const attempted = ref(false)
  const saving = ref(false)
  const feedback = ref('')
  const editor = ref<HTMLElement>()
  const trigger = ref<HTMLElement>()
  const saved = ref<{ id: number; match: string; outbound: string; dns: string; config: string }[]>(
    [],
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  const hasIP = computed(() => conditions.value.some((c) => c.kind === 'ip_cidr'))
  const effectiveDNS = computed(() => (hasIP.value ? 'unchanged' : dns.value))
  const profile = computed(
    () =>
      profiles.value.find((p) => p.value === effectiveDNS.value) ??
      profiles.value[profiles.value.length - 1]!,
  )
  const matchText = computed(() =>
    conditions.value
      .map((c) => {
        const text = `${kinds.find((k) => k.value === c.kind)?.label}: ${matchValues(c.value).join(', ') || '…'}`
        return conditions.value.length > 1 ? `(${text})` : text
      })
      .join(mode.value === 'or' ? ' OR ' : ' AND '),
  )
  const responsePrefix = ref(createDNSResponsePrefix())
  const configuration = computed(() => {
    if (conditions.value.some(conditionError)) return null
    return buildTrafficPolicyConfig({
      conditions: conditions.value,
      mode: mode.value as 'and' | 'or',
      outbound: outbound.value,
      servers: profile.value.servers,
      timeout: props.groups.find((g) => g.id === effectiveDNS.value)?.timeout ?? 5,
      fallback: fallback.value as 'strict' | 'general',
      tagPrefix: responsePrefix.value,
    })
  })
  const configurationJSON = computed(() =>
    configuration.value ? JSON.stringify(configuration.value, null, 2) : '',
  )
  function conditionError(c: Condition) {
    const values = matchValues(c.value)
    if (!values.length) return t('lab.enterAtLeastOneMatchValue')
    for (const value of values) {
      if (c.kind === 'domain' || c.kind === 'domain_suffix') {
        if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(value))
          return t('lab.enterADomainSuchAsExampleComWithoutAUrl')
      }
      if (c.kind === 'ip_cidr' && !/^\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}$/.test(value))
        return t('lab.useAnIpv4RangeForThisPreviewSuchAs192')
      if (c.kind === 'ip_cidr') {
        const [ip, prefix] = value.split('/')
        if (Number(prefix) > 32 || ip!.split('.').some((n) => Number(n) > 255))
          return t('lab.enterAValidIpv4Range')
      }
    }
    return ''
  }
  async function start() {
    responsePrefix.value = createDNSResponsePrefix()
    open.value = true
    attempted.value = false
    feedback.value = ''
    await nextTick()
    editor.value?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true })
  }
  async function close() {
    groupPopover.value?.hide()
    clearTimeout(timer)
    saving.value = false
    open.value = false
    await nextTick()
    trigger.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }
  function save() {
    attempted.value = true
    if (conditions.value.some(conditionError)) return
    saving.value = true
    timer = setTimeout(() => {
      saved.value.push({
        id: Date.now(),
        match: matchText.value,
        outbound: outbound.value,
        dns: profile.value.label,
        config: configurationJSON.value,
      })
      feedback.value = t('lab.trafficPolicyAddedToThisPreviewYourConfigurationHasNot')
      close()
    }, 650)
  }
  onBeforeUnmount(() => clearTimeout(timer))
  onDeactivated(() => groupPopover.value?.hide())

  return {
    previewView,
    t,
    kinds,
    profiles,
    dnsSelect,
    dnsSearch,
    groupPopover,
    groupPopoverOpen,
    newGroup,
    showGroupPopover,
    dnsSearchKeydown,
    dnsCreateKeydown,
    createFromDNSSearch,
    saveQuickGroup,
    groupPopoverHidden,
    open,
    conditions,
    sequence,
    mode,
    outbound,
    dns,
    fallback,
    useGroup,
    returnToDNS,
    attempted,
    saving,
    feedback,
    editor,
    trigger,
    saved,
    hasIP,
    effectiveDNS,
    profile,
    matchText,
    responsePrefix,
    configuration,
    configurationJSON,
    conditionError,
    start,
    close,
    save,
  }
}
