import { FOCUS_PAGES, focusLink } from '../../shared/focusTarget'
import type { Hop, Path } from './store'
export interface Sample {
  inbound: string
  chains: string[]
}
export function observed(p: Path, rows: Sample[]) {
  const first = p.steps[0]!
  const tags = p.steps.slice(1).map((s) => s.tag)
  return rows.some(
    (r) =>
      r.inbound === first.type + '/' + first.tag &&
      r.chains?.length === tags.length &&
      tags.every((x, i) => r.chains[i] === x),
  )
}
export function hopLink(h: Hop) {
  if (h.kind === 'endpoint') return focusLink(FOCUS_PAGES.endpoints, h.tag)
  if (h.kind === 'inbound') return focusLink(FOCUS_PAGES.inbounds, h.tag)
  if (h.kind === 'outbound') return focusLink(FOCUS_PAGES.outbounds, h.tag)
  return '/dashboard/config'
}
export function pathLabel(p: Path) {
  return p.steps.map((h) => h.type + (h.port ? ' :' + h.port : '')).join(' → ')
}
