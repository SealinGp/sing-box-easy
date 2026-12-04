import { ref, onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirm } from '../../../shared/ui/useConfirm'
import type { DNSOptions as DNS } from '../../../shared/config/dns'
import type {
  DNSServerOptions,
  HostsDNSServerOptions,
  DomainStrategy,
} from '../../../shared/config/dns'
import { dnsService } from '../client'

export function useDNSPresets(onApplied: () => void) {
  const { t } = useI18n()

  const { confirm } = useConfirm()

  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')
  const success = ref(false)

  const selectedPreset = ref<string>('smart')
  const enableFakeIP = ref(false)
  const enableHosts = ref(false)
  const hostEntries = ref<Record<string, string | string[]>>({})
  const newHostDomain = ref('')
  const newHostIP = ref('')

  // DNS 策略选项 — value is the backend identifier, label re-translates.
  const strategyOptions = computed<Array<{ label: string; value: DomainStrategy }>>(() => [
    { label: t('setup.dns.strategyOptions.preferIpv4'), value: 'prefer_ipv4' },
    { label: t('setup.dns.strategyOptions.preferIpv6'), value: 'prefer_ipv6' },
    { label: t('setup.dns.strategyOptions.ipv4Only'), value: 'ipv4_only' },
    { label: t('setup.dns.strategyOptions.ipv6Only'), value: 'ipv6_only' },
  ])

  const selectedStrategy = ref<DomainStrategy>('prefer_ipv4')

  // 预设 DNS 配置方案
  interface DNSPreset {
    id: string
    name: string
    description: string
    servers: DNSServerOptions[]
  }

  // Display name/description re-translate on locale switch; server configs
  // (tag/server/port/type) sent to the backend stay unchanged.
  const dnsPresets = computed<DNSPreset[]>(() => [
    {
      id: 'smart',
      name: t('setup.dns.presets.smart.name'),
      description: t('setup.dns.presets.smart.description'),
      servers: [
        {
          type: 'udp',
          tag: 'dns-china',
          server: '223.5.5.5',
          server_port: 53,
        },
        {
          type: 'tls',
          tag: 'dns-google-tls',
          server: '8.8.8.8',
          server_port: 853,
          tls: {},
        },
      ],
    },
    {
      id: 'cloudflare',
      name: t('setup.dns.presets.cloudflare.name'),
      description: t('setup.dns.presets.cloudflare.description'),
      servers: [
        {
          type: 'https',
          tag: 'dns-cloudflare',
          server: '1.1.1.1',
          server_port: 443,
          tls: {},
        },
      ],
    },
    {
      id: 'google',
      name: t('setup.dns.presets.google.name'),
      description: t('setup.dns.presets.google.description'),
      servers: [
        {
          type: 'https',
          tag: 'dns-google',
          server: '8.8.8.8',
          server_port: 443,
          tls: {},
        },
      ],
    },
    {
      id: 'china',
      name: t('setup.dns.presets.china.name'),
      description: t('setup.dns.presets.china.description'),
      servers: [
        {
          type: 'udp',
          tag: 'dns-china',
          server: '223.5.5.5',
          server_port: 53,
        },
      ],
    },
  ])

  // Hosts management functions
  const addHostEntry = () => {
    if (!newHostDomain.value || !newHostIP.value) {
      return
    }

    // Immutable host-entries update — never mutate the existing object.
    const value: string | string[] = newHostIP.value.includes(',')
      ? newHostIP.value
          .split(',')
          .map((ip) => ip.trim())
          .filter((ip) => ip)
      : newHostIP.value.trim()
    hostEntries.value = { ...hostEntries.value, [newHostDomain.value]: value }

    newHostDomain.value = ''
    newHostIP.value = ''
  }

  const removeHostEntry = (domain: string) => {
    const { [domain]: _removed, ...rest } = hostEntries.value
    hostEntries.value = rest
  }

  const getHostIPDisplay = (value: string | string[]): string => {
    if (Array.isArray(value)) {
      return value.join(', ')
    }
    return value
  }

  onMounted(async () => {
    await loadDNSConfig()
  })

  const loadDNSConfig = async () => {
    loading.value = true
    error.value = ''

    try {
      const { data } = await dnsService.getDNS()
      const dns = data
      if (dns && dns.servers && dns.servers.length > 0) {
        // 尝试识别预设配置
        const dnsServers = dns.servers
        const matchedPreset = dnsPresets.value.find((preset) => {
          return (
            preset.servers.length === dnsServers.length &&
            preset.servers.every((ps, i) => {
              const dnsServer = dnsServers[i]
              return dnsServer && ps.tag === dnsServer.tag
            })
          )
        })

        if (matchedPreset) {
          selectedPreset.value = matchedPreset.id
        }

        // 检查 hosts DNS 服务器
        const hostsServer = dnsServers.find((s) => s.type === 'hosts')
        if (hostsServer && 'predefined' in hostsServer && hostsServer.predefined) {
          enableHosts.value = true
          hostEntries.value = { ...hostsServer.predefined }
        }

        // 检查是否启用了 FakeIP
        if (dns.servers.some((server) => server.type === 'fakeip')) enableFakeIP.value = true
        if (dns.fakeip?.enabled) {
          enableFakeIP.value = true
        }

        // 检查策略
        if (dns.strategy) {
          selectedStrategy.value = dns.strategy
        }
      }
    } catch (err: any) {
      console.log('No existing DNS config found')
    } finally {
      loading.value = false
    }
  }

  const saveDNSConfig = async () => {
    if (saving.value || success.value) return
    const preset = dnsPresets.value.find((p) => p.id === selectedPreset.value)
    const resolver = preset?.servers[0]?.tag
    if (!preset || !resolver) {
      error.value = t('setup.dns.invalidPreset')
      return
    }
    if (
      !(await confirm({
        message: [
          t('workspace.presets.dnsImpact'),
          t('workspace.presets.dnsResolverFallback', { resolver }),
        ].join(' '),
        confirmLabel: t('workspace.presets.apply'),
      }))
    )
      return
    saving.value = true
    error.value = ''
    success.value = false

    try {
      const servers: DNSServerOptions[] = [...preset.servers]

      // 添加 hosts DNS 服务器（如果启用）
      if (enableHosts.value && Object.keys(hostEntries.value).length > 0) {
        const hostsServer: HostsDNSServerOptions = {
          type: 'hosts',
          tag: 'local-hosts',
          path: [],
          predefined: hostEntries.value,
        }
        servers.push(hostsServer)
      }

      const dnsConfig: DNS = {
        servers,
        strategy: selectedStrategy.value,
      }

      // 如果启用 FakeIP
      if (enableFakeIP.value) {
        servers.push({
          type: 'fakeip',
          tag: 'dns-fakeip',
          inet4_range: '198.18.0.0/15',
          inet6_range: '2001:2::/48',
        })
      }

      // 添加规则和 final 服务器
      switch (preset.id) {
        case 'smart':
          dnsConfig.rules = [
            {
              rule_set: ['geosite-cn'],
              server: 'dns-china',
            },
            {
              rule_set: ['geosite-category-ads-all'],
              action: 'reject',
            },
          ]
          dnsConfig.final = 'dns-google-tls'
          break
        case 'cloudflare':
          dnsConfig.rules = [
            {
              rule_set: ['geosite-category-ads-all'],
              action: 'reject',
            },
          ]
          dnsConfig.final = 'dns-cloudflare'
          break
        case 'google':
          dnsConfig.rules = [
            {
              rule_set: ['geosite-category-ads-all'],
              action: 'reject',
            },
          ]
          dnsConfig.final = 'dns-google'
          break
        case 'china':
          dnsConfig.rules = [
            {
              rule_set: ['geosite-category-ads-all'],
              action: 'reject',
            },
          ]
          dnsConfig.final = 'dns-china'
          break
      }

      if (enableFakeIP.value) {
        dnsConfig.rules = [
          ...(dnsConfig.rules || []),
          { action: 'route', query_type: ['A', 'AAAA'], server: 'dns-fakeip' },
        ]
      }
      await dnsService.updateDNS(dnsConfig, resolver)
      success.value = true

      // Notify the owning dashboard module to reload after the operation.
      onApplied()
    } catch (err: any) {
      error.value = err.message || t('setup.dns.saveFailed')
    } finally {
      saving.value = false
    }
  }

  return {
    loading,
    saving,
    error,
    success,
    selectedPreset,
    enableFakeIP,
    enableHosts,
    hostEntries,
    newHostDomain,
    newHostIP,
    strategyOptions,
    selectedStrategy,
    dnsPresets,
    addHostEntry,
    removeHostEntry,
    getHostIPDisplay,
    saveDNSConfig,
  }
}
