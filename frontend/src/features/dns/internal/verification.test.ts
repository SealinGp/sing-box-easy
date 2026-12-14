import { describe, expect, it } from 'bun:test'
import { answersDiffer, ruleExamples } from './verification'

describe('DNS verification', () => {
  it('collects concrete names and sets in grouped and nested rules', () => {
    expect(
      ruleExamples([
        {
          rules: [
            { domain_suffix: '.example.com', rule_set: 'custom' },
            { domain: ['www.example.com', 'example.com'], domain_regex: 'foo.*' },
          ],
        },
        { rule_set: ['custom', 'other'] },
      ]),
    ).toEqual({ domains: ['example.com', 'www.example.com'], tags: ['custom', 'other'] })
  })
  it('ignores TTL and order but distinguishes empty answers, errors and RCODE', () => {
    const a = { name: 'example.com', data: '1.2.3.4', ttl: 300, type: 'A' }
    const b = { ...a, data: '4.3.2.1' }
    const core = { result: { status: 0, answers: [a, b] } }
    expect(
      answersDiffer({
        type: 'A',
        core,
        lan: { result: { status: 0, answers: [b, { ...a, ttl: 5 }] } },
      }),
    ).toBe(false)
    expect(answersDiffer({ type: 'A', core, lan: { result: { status: 0, answers: [] } } })).toBe(
      true,
    )
    expect(answersDiffer({ type: 'A', core, lan: { error: 'timeout' } })).toBe(false)
    expect(
      answersDiffer({
        type: 'AAAA',
        core: { result: { status: 0, answers: [] } },
        lan: { result: { status: 3, answers: [] } },
      }),
    ).toBe(true)
  })
})
