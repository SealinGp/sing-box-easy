/** One row represents one simulated connection. Keys include their column to distinguish
 * the direct policy, group and leaf even when their display names are similar. */
export const columns = ['来源设备', '命中策略 / 规则', '出站组', '实际出口']
const paths = [
  ['MacBook Pro', 'Google', 'AI 手动', '东京 01'],
  ['iPhone', 'Google', 'AI 手动', '东京 03'],
  ['MacBook Pro', 'Claude', 'AI 手动', '东京 01'],
  ['客厅电视', '海外流媒体', '流媒体', '香港 02'],
  ['MacBook Pro', '海外自动选择', '自动选择', '大阪 01'],
  ['iPhone', '国内直连', '直连', '本地网络'],
  ['其他设备', '默认直连', '直连', '本地网络'],
]
const batches = [
  { host: 'www.google.com', count: 5, down: 0, up: 4200 },
  { host: 'accounts.google.com', count: 2, down: 0, up: 0 },
  { host: 'claude.ai', count: 3, down: 25200, up: 1700 },
  { host: 'www.netflix.com', count: 4, down: 927000, up: 6800 },
  { host: 'github.com', count: 3, down: 82100, up: 1500 },
  { host: 'www.qq.com', count: 4, down: 13200, up: 950 },
  { host: 'backup.example.net', count: 2, down: 1200, up: 152000 },
]
// Only a subset of configured rules and candidate exits have live connections.
export const ruleCatalog = [
  ...new Set(paths.map((path) => path[1]!)),
  ...Array.from({ length: 42 }, (_, i) => '业务规则 ' + (i + 1)),
]
export const candidates = [
  ...new Set(paths.map((path) => path[3]!)),
  ...Array.from({ length: 123 }, (_, i) => '区域节点 ' + (i + 1)),
]
for (let i = 0; i < 28; i++) {
  paths.push([
    '终端 ' + (1 + (i % 13)),
    '业务规则 ' + (i + 1),
    '业务出口 ' + (1 + (i % 8)),
    '区域节点 ' + (i + 1),
  ])
  batches.push({
    host: 'svc' + (i + 1) + '.example.net',
    count: 2 + (i % 3),
    down: 210 + i * 21,
    up: 110 + i * 10,
  })
}
const matchers = [
  'geosite-google',
  'geosite-google',
  'sea-rulesets-claude',
  'geosite-netflix',
  'geosite-github',
  'geosite-cn',
]
const devices = [...new Set([...paths.map((path) => path[0]), 'NAS', '备份主机'])]
export const nodeKey = (stage: number, label: string) => stage + '/' + label
export const edgeKey = (from: string, to: string) => from + '→' + to
export function sampleFrame(tick: number) {
  return batches.flatMap((batch, i) =>
    Array.from({ length: batch.count }, (_, j) => {
      const factor = 1 + 0.24 * Math.sin(tick * 0.7 + i + j * 0.2)
      const path = paths[i]!
      const nodes = path.map((label, stage) => nodeKey(stage, label))
      const device = i === 6 ? ['NAS', '备份主机'][j]! : path[0]!
      const fallback = i === 6
      const matcher = matchers[i]
      return {
        sourceIp: '192.168.31.' + (100 + devices.indexOf(device)),
        sourcePort: 51000 + i * 8 + j,
        destinationIp: '203.0.113.' + (1 + i),
        destinationPort: fallback ? 8443 : 443,
        network: !fallback && j % 3 === 1 ? 'UDP' : 'TCP',
        reason: fallback
          ? '未命中路由规则, 使用默认出站'
          : matcher
            ? '规则集 ' + matcher
            : '域名等于 ' + batch.host,
        host: batch.host,
        device,
        path,
        nodes,
        edges: nodes.slice(1).map((to, k) => edgeKey(nodes[k]!, to)),
        down: Math.round(batch.down * factor),
        up: Math.round(batch.up * factor),
      }
    }),
  )
}
export type Sample = ReturnType<typeof sampleFrame>[number]
export function selectPaths(rows: Sample[], query: string, key: string) {
  const needle = query.trim().toLowerCase()
  return rows.filter(
    (r) => r.host.includes(needle) && (!key || r.nodes.includes(key) || r.edges.includes(key)),
  )
}
export function totals(rows: Sample[]) {
  return rows.reduce((sum, r) => ({ down: sum.down + r.down, up: sum.up + r.up }), {
    down: 0,
    up: 0,
  })
}
