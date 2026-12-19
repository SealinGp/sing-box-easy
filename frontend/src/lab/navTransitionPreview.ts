// Sample destinations for the menu-transition preview. Identifiers are config
// data and stay untranslated; only the destination names go through i18n.

export type NavTransitionMode = 'current' | 'fade' | 'glide' | 'direction'

export const navTransitionModes: NavTransitionMode[] = ['current', 'fade', 'glide', 'direction']

/** Modes that move one shared pill between destinations instead of recolouring two items. */
export const pillModes = new Set<NavTransitionMode>(['glide', 'direction'])

export interface SampleRow {
  name: string
  detail: string
  tone?: 'ok' | 'warn'
}

export interface SampleDestination {
  /** Key under `nav.*`. */
  key: string
  rows: SampleRow[]
}

export const sampleDestinations: SampleDestination[] = [
  {
    key: 'overview',
    rows: [
      { name: 'sing-box 1.12.12', detail: 'running 3d 4h', tone: 'ok' },
      { name: 'tun-in', detail: '172.19.0.1/30' },
      { name: 'mixed-in', detail: '127.0.0.1:7890' },
    ],
  },
  {
    key: 'subscriptions',
    rows: [
      { name: 'Edge Nodes', detail: '38 nodes, refreshed 12 min ago', tone: 'ok' },
      { name: 'Backup Pool', detail: '9 nodes, refresh failed', tone: 'warn' },
    ],
  },
  {
    key: 'outbounds',
    rows: [
      { name: 'Tokyo Edge', detail: 'vless 48 ms', tone: 'ok' },
      { name: 'Singapore 02', detail: 'trojan 73 ms', tone: 'ok' },
      { name: 'Frankfurt', detail: 'hysteria2 timeout', tone: 'warn' },
      { name: 'direct', detail: 'direct' },
    ],
  },
  {
    key: 'inbounds',
    rows: [
      { name: 'tun-in', detail: 'tun 172.19.0.1/30' },
      { name: 'mixed-in', detail: 'mixed :7890' },
      { name: 'dns-in', detail: 'direct :53' },
    ],
  },
  {
    key: 'route',
    rows: [
      { name: 'domain_suffix = gitea.example.com', detail: 'direct' },
      { name: 'rule_set ∈ geosite-netflix', detail: 'Tokyo Edge' },
      { name: 'ip_cidr ∈ 192.168.0.0/16', detail: 'direct' },
      { name: 'protocol = dns', detail: 'hijack-dns' },
      { name: 'final', detail: 'Edge Nodes' },
    ],
  },
  {
    key: 'dns',
    rows: [
      { name: 'domain_suffix ∈ example.cn', detail: 'dns_local' },
      { name: 'rule_set ∈ geosite-google', detail: 'dns_google' },
      { name: 'query_type ∈ AAAA', detail: 'predefined NOERROR' },
    ],
  },
  {
    key: 'logs',
    rows: [
      { name: '12:04:31 INFO', detail: 'inbound/tun connection to 142.250.72.14:443' },
      { name: '12:04:29 WARN', detail: 'outbound/Frankfurt dial timeout', tone: 'warn' },
      { name: '12:04:22 INFO', detail: 'dns exchange example.org A via dns_google' },
    ],
  },
]
