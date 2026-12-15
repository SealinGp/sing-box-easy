import type { Revisions } from '../../shared/config/downloads/client'
import type { ConnectionRow } from './model'

export interface TraceEvidence {
  revisions: Revisions
  answers: string[]
  resolvers: string[]
  rule_index?: number
  matches: number
  sets: string[]
  health?: {
    at: number
    state: 'reachable' | 'failed' | 'skipped' | 'unknown'
    total: number
    reachable: number
    skipped: number
    delay_ms?: number
  }
  subscription?: string
  subscription_id?: string
  refreshed?: number
  ownership_changed?: boolean
}

// Current process details can change while the tab is hidden. History stays
// bounded by the connection's start, including when the trace has no records.
export function traceRevisions(start: number, observed: Revisions, current?: Revisions): Revisions {
  const history = (event?: Revisions['change']) =>
    event && start > 0 && event.at <= start ? event : undefined
  return {
    ...(current ?? observed),
    change: history(observed.change),
    launch: history(observed.launch),
  }
}

export type Confidence = 'observed' | 'predicted' | 'ambiguous' | 'unavailable'

export function traceSteps(row: ConnectionRow, evidence?: TraceEvidence) {
  const observed = (value: unknown): Confidence => (value ? 'observed' : 'unavailable')
  const steps: { id: string; confidence: Confidence }[] = [
    { id: 'source', confidence: observed(row.source_ip && row.start) },
    { id: 'inbound', confidence: observed(row.inbound) },
    { id: 'destination', confidence: observed(row.host || row.destination_ip) },
    { id: 'dns', confidence: evidence?.answers.length ? 'ambiguous' : 'unavailable' },
    { id: 'rule', confidence: observed(row.rule) },
    { id: 'chain', confidence: observed(row.chains.length) },
    {
      id: 'owner',
      confidence: !evidence?.subscription
        ? 'unavailable'
        : evidence.ownership_changed
          ? 'ambiguous'
          : 'predicted',
    },
  ]
  const first = steps.find((s) => s.confidence !== 'observed')
  return { steps, first }
}
