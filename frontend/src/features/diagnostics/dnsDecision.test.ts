import { expect, test } from 'bun:test'
import { dnsDecision, reachedDnsRules, type DnsProbeResult } from './dnsprobe'

const probe: DnsProbeResult = {
  domain: 'one.example',
  query_type: 'A',
  live: { status: 0, answers: [], elapsed_ms: 10 },
  running_version: '1.14.5',
  log_status: 'corroborated',
  logged_matches: [
    {
      logged_index: 0,
      config_index: 0,
      description: 'domain=one.example',
      action: 'route(local)',
      raw: 'dns: match[0] domain=one.example => route(local)',
      verified: true,
    },
  ],
  attribution: {
    exact: true,
    matched_index: 0,
    final_used: false,
    strategy: '',
    server: 'local',
    unevaluated_before: 0,
    rules: [
      {
        index: 0,
        type: 'default',
        state: 'matched',
        summary: 'domain=one.example',
        terminal: true,
        action: 'route',
        server: 'local',
      },
    ],
  },
  servers: [],
  disagreement: false,
}

test('a log can support the prediction only with explicit evidence from the current API', () => {
  expect(dnsDecision(probe)).toEqual({ index: 0, corroborated: true })
  const match = probe.logged_matches[0]!
  for (const overrides of [
    { log_status: undefined },
    { log_status: '' },
    { log_status: 'unverified' },
    { log_status: 'ambiguous' },
    { log_status: 'read_error' },
    { running_version: undefined },
    { live: undefined },
    { logged_matches: [] },
    { logged_matches: [match, match] },
    { logged_matches: [{ ...match, verified: false }] },
    { logged_matches: [{ ...match, config_index: 1 }] },
    { attribution: { ...probe.attribution, exact: false } },
  ] satisfies Partial<DnsProbeResult>[]) {
    expect(dnsDecision({ ...probe, ...overrides })).toEqual({ index: 0, corroborated: false })
  }
})

test('a stray log cannot steal the final fallback or select a rule before a probe', () => {
  expect(dnsDecision(null)).toEqual({ index: -1, corroborated: false })
  expect(
    dnsDecision({
      ...probe,
      attribution: { ...probe.attribution, matched_index: -1, final_used: true },
    }),
  ).toEqual({ index: -1, corroborated: false })
})

test('only rules up through respond count as reached, with the complete ladder retained', () => {
  const rule = probe.attribution.rules[0]!
  const rules = [
    { ...rule, action: 'evaluate', terminal: false },
    { ...rule, index: 1, action: 'respond' },
    { ...rule, index: 2 },
  ]
  expect(reachedDnsRules({ ...probe.attribution, rules, matched_index: 1 })).toEqual(
    rules.slice(0, 2),
  )
  expect(reachedDnsRules({ ...probe.attribution, rules, matched_index: -1 })).toHaveLength(3)
  expect(reachedDnsRules()).toEqual([])
})
