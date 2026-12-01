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
    width: 1 + Math.min(5, Math.log10(1 + speed / 250) * 1.25),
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
export function projectFlows(rows: Indexed[], t: Translate, groups?: string[], inbound = 'tun-in') {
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
    const n = { key, name, ids: items.map((r) => r.id), color, x, y, kind, hint, outboundGroup }
    nodes.push(n)
    return n
  }
  function connect(from: MapNode, to: MapNode, items: Indexed[], color: string) {
    const start = from.x + (from.kind === 'leaf' ? 6 : 60),
      end = to.x - (to.kind === 'leaf' ? 6 : 60),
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
  const gateway = add(
    'gateway',
    'sing-box',
    rows,
    colors.lan,
    420,
    230,
    'hub',
    t('routeFlow.map.gateway'),
  )
  const lan = add('lan', t('routeFlow.map.lan'), rows, colors.lan, 195, 230, 'branch', inbound)
  connect(lan, gateway, rows, colors.lan)
  const clients = buckets(rows, (r) => r.device, 6, t)
  clients.forEach(([name, items], i) => {
    const n = add('device/' + name, name, items, colors.lan, 42, 65 + i * 49, 'leaf')
    connect(n, lan, items, colors.lan)
  })
  const branches = groups
    ? [...groups.slice(0, 4), ...(groups.length > 4 ? [t('routeFlow.map.otherExits')] : [])].map(
        (name, i) => ({
          name,
          color: [colors.manual, colors.media, colors.auto, colors.direct, colors.other][i]!,
        }),
      )
    : [
        { name: 'AI 手动', color: colors.manual },
        { name: '流媒体', color: colors.media },
        { name: '自动选择', color: colors.auto },
        { name: '直连', color: colors.direct },
        { name: t('routeFlow.map.otherExits'), color: colors.other },
      ]
  const known = branches.slice(0, 4).map((b) => b.name)
  branches.forEach(({ name, color }, i) => {
    const items = rows.filter((r) => (i === 4 ? !known.includes(r.path[2]!) : r.path[2] === name))
    if (!items.length) return
    const y = 62 + i * 83
    const b = add(
      i === 4 ? 'aggregate/exits' : 'exit/' + name,
      name,
      items,
      color,
      653,
      y,
      'branch',
      t('routeFlow.map.rules', { n: new Set(items.map((r) => r.path[1])).size }),
      i === 4 ? undefined : name,
    )
    connect(gateway, b, items, color)
    const leaves = buckets(items, (r) => r.path[3]!, 2, t)
    leaves.forEach(([label, members], j) => {
      const node = add(
        b.key + '/' + label,
        label,
        members,
        color,
        842,
        y + (j - (leaves.length - 1) / 2) * 23,
        'leaf',
        '',
        members.every((row) => row.path[2] === members[0]!.path[2])
          ? members[0]!.path[2]
          : undefined,
      )
      connect(b, node, members, color)
    })
  })
  return { nodes, links }
}
