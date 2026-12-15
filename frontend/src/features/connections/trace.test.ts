import { describe, expect, test } from 'bun:test'
import { traceRevisions, traceSteps, type TraceEvidence } from './trace'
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

test('new launches and saves refresh current status without rewriting pre-connection history', () => {
  const observed = { ...evidence.revisions, change: { at: 1200, kind: 'save' } }
  const latest = {
    ...observed,
    state: 'applied' as const,
    started: 10,
    active: 'new',
    saved: 'new',
    launch: { at: 10000, kind: 'restart' },
    change: { at: 9000, kind: 'save' },
  }
  const current = traceRevisions(row.start, observed, latest)
  expect(current.started).toBe(10)
  expect(current.saved).toBe('new')
  expect(current.change).toEqual(observed.change)
  expect(current.launch).toBeUndefined()
  expect(traceRevisions(0, observed, latest).change).toBeUndefined()
  expect(traceRevisions(row.start, latest).launch).toBeUndefined()
})
