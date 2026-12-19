import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useToast } from 'primevue/usetoast'
import {
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  BeakerIcon,
  CubeTransparentIcon,
  PlusIcon,
  SwatchIcon,
} from '@heroicons/vue/24/outline'
import type { TableColumn } from '../shared/ui/Table.vue'
import Popover from '../shared/ui/volt/Popover.vue'
import { provideInterfaceMotion } from '../shared/ui/useInterfaceMotion'
import { useNavIndicator } from '../shared/ui/useNavIndicator'
import { inject, provide, type InjectionKey } from 'vue'

function createLabWorkspace() {
  const { t } = useI18n()

  provideInterfaceMotion()
  // A living reference: import production primitives and read production tokens.
  // No API services, persistent storage, or second set of component styles.
  // Design direction informed by unslop, Damir Sokolovsky (@heydamir), CC BY 4.0:
  // https://github.com/heydamir/unslop
  interface SampleOutbound {
    tag: string
    server: string
    port: number
    protocol: string
    status: 'Ready' | 'Pending'
  }
  const fixtures: SampleOutbound[] = [
    {
      tag: 'Tokyo edge',
      server: 'tokyo.example.com',
      port: 443,
      protocol: 'VLESS',
      status: 'Ready',
    },
    {
      tag: 'Singapore relay',
      server: 'sg.example.com',
      port: 8443,
      protocol: 'Trojan',
      status: 'Ready',
    },
    { tag: 'Home gateway', server: '192.0.2.10', port: 1080, protocol: 'SOCKS', status: 'Pending' },
  ]
  const rows = ref(fixtures.map((row) => ({ ...row })))
  const query = ref('')
  const tableState = ref('data')
  const tableStates = [
    {
      get label() {
        return t('lab.populated')
      },
      value: 'data',
    },
    {
      get label() {
        return t('lab.empty')
      },
      value: 'empty',
    },
    {
      get label() {
        return t('lab.loading')
      },
      value: 'loading',
    },
  ]
  const columns: TableColumn[] = [
    {
      key: 'tag',
      get label() {
        return t('lab.outbound')
      },
    },
    {
      key: 'protocol',
      get label() {
        return t('lab.protocol')
      },
    },
    {
      key: 'status',
      get label() {
        return t('lab.status')
      },
    },
    {
      key: 'actions',
      get label() {
        return t('lab.actions')
      },
      align: 'right',
    },
  ]
  const filteredRows = computed(() =>
    rows.value.filter((row) =>
      `${row.tag} ${row.server} ${row.protocol}`.toLowerCase().includes(query.value.toLowerCase()),
    ),
  )
  const protocols = ['VLESS', 'Trojan', 'SOCKS', 'Shadowsocks', 'Hysteria2', 'TUIC']
  const protocol = ref('VLESS')
  const tag = ref('Tokyo edge')
  const server = ref('tokyo.example.com')
  const port = ref<string | number>(443)
  const domains = ref(['example.com', 'example.org'])
  const networks = ref(['TCP'])
  const notes = ref('Primary route for this workspace')
  const submitted = ref(false)
  const enabled = ref(true)
  const listenerPanel = ref<InstanceType<typeof Popover> | null>(null)
  const listenerOpen = ref(false)
  const listenerName = ref('Local listener')
  const listenerProtocol = ref('Mixed')
  const saveFeedback = ref('')
  const overlayFeedback = ref('')
  const actionFeedback = ref({
    summary: t('lab.chooseAButtonToPreviewItsFeedback'),
    severity: 'info',
  })
  const alertVisible = ref(true)
  const sampleLoading = ref(false)
  let sampleRequest: ReturnType<typeof setTimeout> | undefined
  function simulateRequest() {
    sampleLoading.value = true
    sampleRequest = setTimeout(() => {
      sampleLoading.value = false
    }, 1600)
  }
  const toast = useToast()
  const tagError = computed(() =>
    submitted.value && !tag.value.trim() ? t('lab.enterAnOutboundName') : '',
  )
  const serverError = computed(() =>
    submitted.value && !server.value.trim() ? t('lab.enterAServerAddress') : '',
  )
  const portError = computed(() =>
    submitted.value &&
    (!Number.isInteger(Number(port.value)) || Number(port.value) < 1 || Number(port.value) > 65535)
      ? t('lab.useAPortBetween1And65535')
      : '',
  )

  function notify(summary: string, severity: 'success' | 'info' | 'warn' | 'error' = 'success') {
    actionFeedback.value = { summary, severity }
  }
  function saveSample() {
    submitted.value = true
    if (tagError.value || serverError.value || portError.value) return
    const sample: SampleOutbound = {
      tag: tag.value.trim(),
      server: server.value.trim(),
      port: Number(port.value),
      protocol: protocol.value,
      status: enabled.value ? 'Ready' : 'Pending',
    }
    const index = rows.value.findIndex((row) => row.tag === sample.tag)
    if (index >= 0) rows.value[index] = sample
    else rows.value.push(sample)
    query.value = ''
    tableState.value = 'data'
    saveFeedback.value = t('lab.sampleSaved')
  }
  function editSample(row: SampleOutbound) {
    tag.value = row.tag
    server.value = row.server
    port.value = row.port
    protocol.value = row.protocol
    enabled.value = row.status === 'Ready'
    submitted.value = false
    document.getElementById('lab-outbound-form')?.scrollIntoView({ block: 'center' })
  }
  function reset() {
    clearTimeout(sampleRequest)
    sampleLoading.value = false
    rows.value = fixtures.map((row) => ({ ...row }))
    query.value = ''
    tableState.value = 'data'
    protocol.value = 'VLESS'
    tag.value = 'Tokyo edge'
    server.value = 'tokyo.example.com'
    port.value = 443
    domains.value = ['example.com', 'example.org']
    networks.value = ['TCP']
    notes.value = 'Primary route for this workspace'
    enabled.value = true
    submitted.value = false
    listenerPanel.value?.hide()
    listenerName.value = 'Local listener'
    listenerProtocol.value = 'Mixed'
    saveFeedback.value = ''
    overlayFeedback.value = ''
    actionFeedback.value = { summary: t('lab.chooseAButtonToPreviewItsFeedback'), severity: 'info' }
    alertVisible.value = true
    activeView.value = 'Outbounds'
    detailsOpen.value = false
    pickedNode.value = 'No node selected'
    toast.removeAllGroups()
  }

  const sections = [
    {
      id: 'nav-transitions',
      get label() {
        return t('lab.navTransitions.title')
      },
      icon: ArrowsRightLeftIcon,
    },
    {
      id: 'palettes',
      get label() {
        return t('lab.colorDirections')
      },
      icon: SwatchIcon,
    },
    {
      id: 'workspace',
      get label() {
        return t('lab.workingExample')
      },
      icon: CubeTransparentIcon,
    },
    {
      id: 'components',
      get label() {
        return t('lab.components')
      },
      icon: PlusIcon,
    },
    {
      id: 'motion',
      get label() {
        return t('lab.motionNavigation')
      },
      icon: ArrowRightIcon,
    },
    {
      id: 'feedback',
      get label() {
        return t('lab.feedbackOverlays')
      },
      icon: BeakerIcon,
    },
    {
      id: 'foundations',
      get label() {
        return t('lab.foundations')
      },
      icon: SwatchIcon,
    },
  ]
  const viewTabs = ['Outbounds', 'DNS', 'Routes']
  const activeView = ref('Outbounds')
  const detailsOpen = ref(false)
  const pickedNode = ref('No node selected')
  const viewNav = ref<HTMLElement | null>(null)
  const viewIndicator = ref<HTMLElement | null>(null)
  const { measure: measureView } = useNavIndicator({
    scroller: viewNav,
    content: viewNav,
    indicator: viewIndicator,
    selector: '[aria-selected="true"]',
  })
  watch(activeView, measureView, { flush: 'post' })
  function stepView(tab: string, direction: number) {
    activeView.value =
      viewTabs[(viewTabs.indexOf(tab) + viewTabs.length + direction) % viewTabs.length]!
    nextTick(() => document.getElementById(`lab-tab-${activeView.value}`)?.focus())
  }
  const colors = [
    {
      get label() {
        return t('lab.primary')
      },
      token: '--color-primary',
    },
    {
      get label() {
        return t('lab.background')
      },
      token: '--color-bg-primary',
    },
    {
      get label() {
        return t('lab.primaryText')
      },
      token: '--color-text-primary',
    },
    {
      get label() {
        return t('lab.secondaryText')
      },
      token: '--color-text-secondary',
    },
    {
      get label() {
        return t('lab.border')
      },
      token: '--color-border',
    },
    {
      get label() {
        return t('lab.success')
      },
      token: '--color-success',
    },
    {
      get label() {
        return t('lab.warning')
      },
      token: '--color-warning',
    },
    {
      get label() {
        return t('lab.danger')
      },
      token: '--color-danger',
    },
  ]
  const metrics = [
    {
      get label() {
        return t('lab.tableRadius')
      },
      token: '--radius-table',
    },
    {
      get label() {
        return t('lab.badgeRadius')
      },
      token: '--radius-badge',
    },
    {
      get label() {
        return t('lab.controlRadius')
      },
      token: '--radius-control',
    },
    {
      get label() {
        return t('lab.surfaceRadius')
      },
      token: '--radius-surface',
    },
    {
      get label() {
        return t('lab.pageGutter')
      },
      token: '--space-gutter',
    },
    {
      get label() {
        return t('lab.cardPadding')
      },
      token: '--space-card',
    },
  ]
  const tokenValues = ref<Record<string, string>>({})
  const preview = ref<HTMLElement | null>(null)
  const fontFamily = ref('')
  const darkMode = ref(false)
  let scheme: MediaQueryList | undefined
  function readTheme() {
    if (!preview.value) return
    const style = getComputedStyle(preview.value)
    tokenValues.value = Object.fromEntries(
      [...colors, ...metrics].map(({ token }) => [token, style.getPropertyValue(token).trim()]),
    )
    fontFamily.value = getComputedStyle(document.body).fontFamily
    darkMode.value = scheme?.matches ?? false
  }
  onMounted(() => {
    scheme = window.matchMedia('(prefers-color-scheme: dark)')
    readTheme()
    scheme.addEventListener('change', readTheme)
  })
  onBeforeUnmount(() => {
    scheme?.removeEventListener('change', readTheme)
    clearTimeout(sampleRequest)
  })

  return {
    t,
    fixtures,
    rows,
    query,
    tableState,
    tableStates,
    columns,
    filteredRows,
    protocols,
    protocol,
    tag,
    server,
    port,
    domains,
    networks,
    notes,
    enabled,
    listenerPanel,
    listenerOpen,
    listenerName,
    listenerProtocol,
    saveFeedback,
    overlayFeedback,
    actionFeedback,
    alertVisible,
    sampleLoading,
    simulateRequest,
    toast,
    tagError,
    serverError,
    portError,
    notify,
    saveSample,
    editSample,
    reset,
    sections,
    viewTabs,
    activeView,
    detailsOpen,
    pickedNode,
    viewNav,
    viewIndicator,
    stepView,
    colors,
    metrics,
    tokenValues,
    preview,
    fontFamily,
    darkMode,
  }
}

const workspaceKey: InjectionKey<ReturnType<typeof createLabWorkspace>> = Symbol('lab-workspace')

export function provideLabWorkspace() {
  const state = createLabWorkspace()
  provide(workspaceKey, state)
  return state
}

export function useLabWorkspace() {
  const state = inject(workspaceKey)
  if (!state) throw new Error('Lab specimens require a Lab workspace')
  return state
}
