export interface MapItem {
  key: string
  name: string
  ids: number[]
  color: string
}
export interface MapNode extends MapItem {
  x: number
  y: number
  kind: 'hub' | 'branch' | 'leaf'
  outboundGroup?: string
  proxyTag?: string
  hint: string
}
export const colors = {
  lan: 'text-sky-600 dark:text-sky-400',
  manual: 'text-violet-600 dark:text-violet-400',
  media: 'text-pink-600 dark:text-pink-400',
  auto: 'text-teal-600 dark:text-teal-400',
  direct: 'text-amber-600 dark:text-amber-400',
  other: 'text-slate-500 dark:text-slate-400',
}
interface Indexed {
  id: number
  device: string
  path: string[]
  up: number
  down: number
}
export interface FlowLink extends MapItem {
  d: string
  active: boolean
  width: number
  duration: number
  reverse: boolean
  idle: boolean
}
export function linkMotion(up: number, down: number) {
  const speed = up + down
  return {
    width: 0.65 + Math.min(2.35, Math.log10(1 + speed / 250) * 0.65),
    duration: 2.6 / (1 + Math.log10(1 + speed / 5000)),
    reverse: down > up,
    idle: speed === 0,
  }
}
type Translate = (key: string, values?: Record<string, number>) => string

function buckets(rows: Indexed[], field: (r: Indexed) => string, limit: number, t: Translate) {
  const groups = new Map<string, Indexed[]>()
  for (const r of rows) {
    const name = field(r)
    const a = groups.get(name) ?? []
    a.push(r)
    groups.set(name, a)
  }
  const sorted = [...groups].sort((a, b) => volume(b[1]) - volume(a[1]))
  const visible = sorted.slice(0, limit)
  const rest = sorted.slice(limit)
  if (rest.length)
    visible.push([
      rest.length === 1 ? rest[0]![0] : t('routeFlow.map.others', { n: rest.length }),
      rest.flatMap(([, items]) => items),
    ])
  return visible
}
function volume(rows: Indexed[]) {
  return rows.reduce((sum, r) => sum + r.up + r.down, 0)
}
export function projectFlows(
  rows: Indexed[],
  t: Translate,
  groups?: string[],
  inbound = 'tun-in',
  expanded = false,
) {
  const nodes: MapNode[] = []
  const links: (MapItem & { d: string })[] = []
  function add(
    key: string,
    name: string,
    items: Indexed[],
    color: string,
    x: number,
    y: number,
    kind: MapNode['kind'],
    hint = '',
    outboundGroup?: string,
  ) {
    const n: MapNode = {
      key,
      name,
      ids: items.map((r) => r.id),
      color,
      x,
      y,
      kind,
      hint,
      outboundGroup,
    }
    nodes.push(n)
    return n
  }
  function connect(from: MapNode, to: MapNode, items: Indexed[], color: string) {
    const start = from.x + (from.kind === 'leaf' ? 6 : 50),
      end = to.x - (to.kind === 'leaf' ? 6 : 50),
      mid = (start + end) / 2
    links.push({
      key: from.key + '>' + to.key,
      name: from.name + ' → ' + to.name,
      ids: items.map((r) => r.id),
      color,
      d: `M${start} ${from.y} C${mid} ${from.y}, ${mid} ${to.y}, ${end} ${to.y}`,
    })
  }
  if (!rows.length) return { nodes, links }
  const clients = buckets(rows, (r) => r.device, expanded ? Infinity : 6, t)
  const names = groups ?? ['AI 手动', '流媒体', '自动选择', '直连']
  const visibleNames = new Set(expanded ? names : names.slice(0, 4))
  const exits = new Map<string | undefined, Indexed[]>()
  for (const row of rows) {
    const tag = row.path[2]!
    const key = visibleNames.has(tag) ? tag : undefined
    if (!exits.has(key)) exits.set(key, [])
    exits.get(key)!.push(row)
  }
  const branches = [...visibleNames, undefined].flatMap((tag) => {
    const items = exits.get(tag)
    if (!items) return []
    const leaves = buckets(items, (row) => row.path[3]!, expanded ? Infinity : 2, t)
    return [{ tag, items, leaves, height: Math.max(46, leaves.length * 22) }]
  })
  const branchHeight = branches.reduce((sum, branch) => sum + branch.height, 0)
  const height = Math.max(92, branchHeight, clients.length * 28)
  const middle = 12 + height / 2
  const gateway = add(
    'gateway',
    'sing-box',
    rows,
    colors.lan,
    420,
    middle,
    'hub',
    t('routeFlow.map.gateway'),
  )
  const lan = add('lan', t('routeFlow.map.lan'), rows, colors.lan, 195, middle, 'branch', inbound)
  connect(lan, gateway, rows, colors.lan)
  clients.forEach(([name, items], i) => {
    const n = add(
      'device/' + name,
      name,
      items,
      colors.lan,
      42,
      middle + (i - (clients.length - 1) / 2) * 28,
      'leaf',
    )
    connect(n, lan, items, colors.lan)
  })
  const palette = [colors.manual, colors.media, colors.auto, colors.direct]
  let top = middle - branchHeight / 2
  branches.forEach(({ tag, items, leaves, height }, i) => {
    const name = tag ?? t('routeFlow.map.otherExits')
    const color = tag === undefined ? colors.other : palette[i % palette.length]!
    const y = top + height / 2
    top += height
    const b = add(
      tag === undefined ? 'aggregate/exits' : 'exit/' + tag,
      name,
      items,
      color,
      653,
      y,
      'branch',
      t('routeFlow.map.rules', { n: new Set(items.map((r) => r.path[1])).size }),
      tag,
    )
    if (tag) b.proxyTag = tag
    connect(gateway, b, items, color)
    leaves.forEach(([label, members], j) => {
      const node = add(
        b.key + '/' + label,
        label,
        members,
        color,
        842,
        y + (j - (leaves.length - 1) / 2) * 22,
        'leaf',
        '',
        members.every((row) => row.path[2] === members[0]!.path[2])
          ? members[0]!.path[2]
          : undefined,
      )
      if (members.every((row) => row.path[3] === label)) node.proxyTag = label
      connect(b, node, members, color)
    })
  })
  return { nodes, links }
}
