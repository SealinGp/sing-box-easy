import { describe, expect, test } from 'bun:test'
import { traceSteps, type TraceEvidence } from './trace'
import type { ConnectionRow } from './model'

const row = {
  source_ip: '192.0.2.4',
  start: 2000,
  inbound: 'tun/home',
  host: 'example.test',
  rule: 'final',
  chains: ['group', 'exit'],
} as ConnectionRow

const evidence: TraceEvidence = {
  revisions: { state: 'unknown', saved: 'file' },
  answers: ['192.0.2.7'],
  resolvers: ['local'],
  sets: [],
  matches: 0,
  subscription: 'Provider',
}

describe('connection evidence', () => {
  test('reports the first gap and keeps live observations apart from inferred ownership', () => {
    const { steps, first } = traceSteps(row, evidence)
    expect(first).toEqual({ id: 'dns', confidence: 'ambiguous' })
    expect(steps.find((s) => s.id === 'chain')?.confidence).toBe('observed')
    expect(steps.find((s) => s.id === 'owner')?.confidence).toBe('predicted')
    expect(traceSteps(row, { ...evidence, ownership_changed: true }).steps.at(-1)?.confidence).toBe(
      'ambiguous',
    )
  })
  test('missing evidence stays unavailable', () => {
    expect(traceSteps(row).first).toEqual({ id: 'dns', confidence: 'unavailable' })
    expect(traceSteps({ ...row, start: 0 }, evidence).first?.id).toBe('source')
    expect(traceSteps({ ...row, inbound: '' }, evidence).first?.id).toBe('inbound')
    expect(
      traceSteps({ ...row, chains: [] }, evidence).steps.find((s) => s.id === 'chain')?.confidence,
    ).toBe('unavailable')
  })
})
