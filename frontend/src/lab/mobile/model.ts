export const groups = [
  { name: 'Global', options: ['HK', 'JP', 'SG', 'TW', 'US', 'DE'] },
  { name: 'Streaming', options: ['JP', 'TW', 'US'] },
  { name: 'AI', options: ['US', 'SG', 'JP'] },
]
export const nodes = [
  ['HK', '香港', 'Hong Kong', '01', 32],
  ['JP', '东京', 'Tokyo', '02', 48],
  ['SG', '新加坡', 'Singapore', '01', 65],
  ['TW', '台北', 'Taipei', '03', 21],
  ['US', '洛杉矶', 'Los Angeles', '01', 158],
  ['DE', '法兰克福', 'Frankfurt', '02', 0],
].map(([id, zh, en, num, ms], i) => ({
  id: String(id),
  zh: zh + ' ' + num,
  en: en + ' ' + num,
  ms: Number(ms),
  type: i % 2 ? 'Trojan' : 'VLESS',
  server: String(id).toLowerCase() + '.example.com',
}))
export const hosts = [
  'api.github.com',
  'www.youtube.com',
  'music.apple.com',
  'cdn.jsdelivr.net',
  'www.google.com',
  'gateway.icloud.com',
  'registry.npmjs.org',
  'assets.example.com',
  'www.cloudflare.com',
  'dns.google',
]
export function sessions() {
  return Array.from({ length: 48 }, (_, id) => ({
    id,
    host: hosts[id % hosts.length]!,
    device: ['MacBook Pro', 'iPhone', 'Apple TV', 'iPad mini'][id % 4]!,
    ip: '192.168.9.' + (10 + (id % 4)),
    protocol: id % 3 ? 'TCP' : 'UDP',
    closed: id >= 39,
    mb: Math.round(1380 / (id + 2)) / 10,
  }))
}
export type Kind = 'inbounds' | 'outbounds' | 'subscriptions'
export const inboundTypes = ['mixed', 'socks', 'http']
export const outboundTypes = ['socks', 'http']

export function entry(
  kind: Kind,
  id: number,
  name = '',
  type = kind === 'inbounds' ? 'mixed' : 'socks',
) {
  return {
    kind,
    id,
    name,
    type,
    address:
      kind === 'inbounds' ? '127.0.0.1' : kind === 'subscriptions' ? '' : 'proxy.example.com',
    port: kind === 'inbounds' ? 2080 : 443,
    automatic: true,
    interval: '24h',
    managed: false,
    nodeId: null as string | null,
    subscriptionId: null as number | null,
    quota: null as { used: number; total: number; expires: string } | null,
    updated: false,
    progress: 0,
    failed: false,
  }
}
export type Entry = ReturnType<typeof entry>
export function records(): Entry[] {
  return [
    ...inboundTypes.map((type, i) => ({
      ...entry('inbounds', i, type + '-in', type),
      port: [2080, 1080, 8080][i]!,
    })),
    ...['Atlas', 'Pacific', 'Aurora'].map((name, i) => ({
      ...entry('subscriptions', 10 + i, name, 'http'),
      address: 'https://example.com/' + name,
      quota: { used: [28, 56, 84][i]!, total: 100, expires: '2027-0' + (i + 2) + '-12' },
    })),
    entry('outbounds', 20, 'Edge · Tokyo'),
    ...nodes.map((n, i) => ({
      ...entry('outbounds', 30 + i, n.en, n.type),
      address: n.server,
      managed: true,
      nodeId: n.id,
      subscriptionId: 10 + (i % 3),
    })),
  ]
}

export function subscriptionNodes(items: Entry[], subscriptionId: number) {
  return items.filter((item) => item.subscriptionId === subscriptionId)
}

export function applyDraft(item: Entry, draft: Entry) {
  Object.assign(item, {
    name: draft.name.trim(),
    type: draft.type,
    address: draft.address.trim(),
    port: draft.port,
    automatic: draft.automatic,
    interval: draft.interval.trim(),
  })
}

export function parseOutbound(raw: string) {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  if (Object.keys(data).some((key) => !['type', 'tag', 'server', 'server_port'].includes(key))) {
    return null
  }
  const { type, tag, server, server_port } = data as Record<string, unknown>
  if (
    typeof type !== 'string' ||
    !outboundTypes.includes(type) ||
    typeof tag !== 'string' ||
    typeof server !== 'string' ||
    typeof server_port !== 'number' ||
    !Number.isInteger(server_port)
  ) {
    return null
  }
  return { name: tag, type, address: server, port: server_port }
}

export function validate(item: Entry, items: Entry[]) {
  if (!item.name.trim()) return 'name'
  if (items.some((r) => r.kind === item.kind && r.id !== item.id && r.name === item.name.trim()))
    return 'duplicate'
  if (item.kind === 'subscriptions') {
    const url = item.address.trim()
    if (!/^https?:\/\/[^/\s]+\S*$/i.test(url) || !URL.canParse(url)) return 'address'
    if (item.automatic && !/^[1-9]\d*[hdw]$/.test(item.interval.trim())) return 'interval'
  } else {
    if (!item.address.trim() || /\s/.test(item.address.trim())) return 'address'
    if (!Number.isInteger(item.port) || item.port < 1 || item.port > 65535) return 'port'
  }
  return ''
}
export function technical(r: Entry) {
  if (r.kind === 'subscriptions')
    return {
      name: r.name.trim(),
      url: r.address.trim(),
      auto_update: r.automatic,
      interval: r.automatic ? r.interval.trim() : undefined,
    }
  const address =
    r.kind === 'inbounds'
      ? { listen: r.address.trim(), listen_port: r.port }
      : { server: r.address.trim(), server_port: r.port }
  return { type: r.type.toLowerCase(), tag: r.name.trim(), ...address }
}
