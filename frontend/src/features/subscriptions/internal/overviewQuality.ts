import type { ProbePoint } from '../../../shared/probe'

export function overviewQuality(rows: readonly { probe: ProbePoint | null }[]) {
  let total = 0
  let reachable = 0
  let sampled = 0
  for (const { probe } of rows) {
    if (!probe || probe.total <= 0) continue
    total += probe.total
    reachable += probe.reachable
    sampled++
  }
  return total ? { total, reachable, sampled } : null
}
