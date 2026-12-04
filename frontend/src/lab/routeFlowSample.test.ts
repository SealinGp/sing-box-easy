import { createI18n } from 'vue-i18n'
import routeFlow from '../i18n/locales/zh/routeFlow'
import { projectFlows } from '../features/topology/flowProjection'
import { expect, test } from 'bun:test'
import { edgeKey, nodeKey, sampleFrame, selectPaths, totals } from './routeFlowSample'

const { t } = createI18n({ legacy: false, locale: 'zh', messages: { zh: { routeFlow } } }).global

test('trace follows the same connections across a shared exit and preserves upload-only traffic', () => {
  const rows = sampleFrame(0)
  const tokyo = edgeKey(nodeKey(2, 'AI 手动'), nodeKey(3, '东京 01'))
  const matches = selectPaths(rows, ' GOOGLE.COM ', tokyo)
  expect(matches).toHaveLength(5)
  expect(totals(matches).down).toBe(0)
  expect(totals(matches).up).toBeGreaterThan(0)
  expect(selectPaths(rows, 'netflix', tokyo)).toHaveLength(0)
  expect(selectPaths(rows, '', nodeKey(1, '默认直连'))).toHaveLength(2)
  expect(sampleFrame(1).map((row) => row.nodes)).toEqual(rows.map((row) => row.nodes))
})

test('each gateway branch accounts for its own connections once', () => {
  const rows = sampleFrame(0).map((r, id) => ({ ...r, id }))
  const graph = projectFlows(rows, t)
  const ids = graph.links
    .filter((l) => l.key.startsWith('gateway>'))
    .flatMap((l) => l.ids)
    .sort((a, b) => a - b)
  expect(ids).toEqual(rows.map((r) => r.id))
  expect(graph.nodes.find((n) => n.key === 'exit/直连')?.ids).toContain(
    rows.find((r) => r.path[1] === '默认直连')!.id,
  )
})

test('concurrent device connections retain distinct stable endpoints and their route explanation', () => {
  const sameHost = (tick: number) =>
    sampleFrame(tick).filter((row) => row.device === 'MacBook Pro' && row.host === 'www.google.com')
  const endpoints = (tick: number) =>
    sameHost(tick).map((row) =>
      [row.network, row.sourceIp, row.sourcePort, row.destinationIp, row.destinationPort].join('/'),
    )
  expect(new Set(endpoints(0)).size).toBe(5)
  expect(endpoints(1)).toEqual(endpoints(0))
  expect(new Set(sameHost(0).map((row) => row.network)).size).toBe(2)
  expect(sameHost(0)[0]?.reason).toContain('geosite-google')
})

test('exit nodes identify their own group, while a mixed branch cannot select an arbitrary group', () => {
  const { nodes } = projectFlows(
    sampleFrame(0).map((row, id) => ({ ...row, id })),
    t,
  )
  expect(nodes.find((n) => n.name === 'AI 手动')?.outboundGroup).toBe('AI 手动')
  expect(nodes.find((n) => n.name === '东京 03')?.outboundGroup).toBe('AI 手动')
  expect(nodes.find((n) => n.name === '大阪 01')?.outboundGroup).toBe('自动选择')
  expect(nodes.find((n) => n.name === '其他出站组')?.outboundGroup).toBeUndefined()
})

test('runtime exit tags stay distinct from the overflow branch', () => {
  const groups = ['其他出站组', 'Tokyo', 'direct', 'backup', 'edge-a', 'edge-b']
  const rows = groups.map((group, id) => ({
    id,
    device: '192.0.2.10',
    up: 0,
    down: 100,
    path: ['192.0.2.10', 'final', group, group],
  }))
  const { nodes } = projectFlows(rows, t, groups, 'tun/home')
  expect(nodes.find((node) => node.key === 'exit/其他出站组')?.ids).toEqual([0])
  expect(nodes.find((node) => node.key === 'aggregate/exits')?.ids).toEqual([4, 5])
  expect(nodes.find((node) => node.key === 'lan')?.hint).toBe('tun/home')
})

test('closing the last connection removes its device and preserves the remaining connection IDs', () => {
  const catalog = sampleFrame(0).map((row, id) => ({ ...row, id }))
  const closed = catalog.find((row) => row.device === 'NAS')!
  const remaining = catalog.filter((row) => row.id !== closed.id)
  const graph = projectFlows(remaining, t)
  expect(graph.nodes.some((node) => node.key === 'device/NAS')).toBe(false)
  expect(graph.links.every((link) => !link.ids.includes(closed.id))).toBe(true)
  expect(graph.nodes.find((node) => node.key === 'gateway')?.ids).toEqual(
    remaining.map((row) => row.id),
  )
  expect(projectFlows([], t)).toEqual({ nodes: [], links: [] })
})

test('full-window projection exposes every active device, exit group and member', () => {
  const rows = sampleFrame(0).map((row, id) => ({ ...row, id }))
  const groups = [...new Set(rows.map((row) => row.path[2]!))]
  const { nodes } = projectFlows(rows, t, groups, 'tun/home', true)
  expect(nodes.filter((node) => node.key.startsWith('device/'))).toHaveLength(
    new Set(rows.map((row) => row.device)).size,
  )
  expect(nodes.filter((node) => node.kind === 'branch' && node.outboundGroup)).toHaveLength(
    groups.length,
  )
  for (const row of rows) {
    expect(
      nodes.find((node) => node.key === 'exit/' + row.path[2] + '/' + row.path[3])?.ids,
    ).toContain(row.id)
  }
})
