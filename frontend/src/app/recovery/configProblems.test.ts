import { describe, expect, test } from 'bun:test'
import { createI18n } from 'vue-i18n'
import en from '../../i18n/locales/en/configProblem'
import zh from '../../i18n/locales/zh/configProblem'
import {
  PROBLEM_FIELDS,
  destinationFor,
  groupProblems,
  messageKey,
  parseConfigProblems,
  type ConfigProblem,
} from './configProblems'

// The body the backend sends for issue #14's situation.
const body = {
  stage: 'panel_guard',
  reason: 'outbound_reference',
  problems: [
    { kind: 'missing_outbound', field: 'route.rules', where: 'route.rules[3]', tag: 'JP' },
    { kind: 'missing_outbound', field: 'route.final', where: 'route.final', tag: 'Other Nodes' },
    { kind: 'empty_group', field: 'dns.servers', where: 'dns.servers[0].detour', tag: 'hollow' },
  ],
}

describe('parseConfigProblems', () => {
  test('reads the backend body', () => {
    expect(parseConfigProblems(body)).toEqual(
      body.problems.map((problem) => ({ ...problem, target: 'outbound' })) as ConfigProblem[],
    )
  })

  test('any other error body is not a config problem', () => {
    expect(parseConfigProblems(null)).toEqual([])
    expect(parseConfigProblems('boom')).toEqual([])
    expect(parseConfigProblems({ stage: 'core_check', core_version: '1.12.25' })).toEqual([])
    expect(parseConfigProblems({ reason: 'something_else', problems: body.problems })).toEqual([])
    expect(parseConfigProblems({ reason: 'outbound_reference', problems: 'nope' })).toEqual([])
  })

  test('entries this build cannot act on are dropped, not shown as blank rows', () => {
    const problems = parseConfigProblems({
      reason: 'outbound_reference',
      problems: [
        { kind: 'missing_outbound', field: 'route.final', where: 'route.final', tag: 'ok' },
        { kind: 'missing_outbound', field: 'ntp.detour', where: 'ntp.detour', tag: 'future-field' },
        { kind: 'future_kind', field: 'route.final', where: 'route.final', tag: 'x' },
        { kind: 'missing_outbound', field: 'route.final', where: 'route.final', tag: '' },
        { kind: 'missing_outbound', field: 'toString', where: 'x', tag: 'prototype-key' },
        null,
        'junk',
      ],
    })
    expect(problems.map((problem) => problem.tag)).toEqual(['ok'])
  })

  test('a missing path falls back to the field name', () => {
    const [problem] = parseConfigProblems({
      reason: 'outbound_reference',
      problems: [{ kind: 'missing_outbound', field: 'route.final', tag: 'x' }],
    })
    expect(problem!.where).toBe('route.final')
  })
})

describe('dependency reviews', () => {
  const review = (...problems: unknown[]) =>
    parseConfigProblems({ reason: 'dependency_review', problems })

  test('a referenced inbound leads to the rule that uses it', () => {
    expect(
      review({
        kind: 'missing',
        where: 'route.rules[1].inbound[0]',
        target: { kind: 'inbound', tag: 'lan' },
        message: 'x',
      }),
    ).toEqual([
      {
        kind: 'missing',
        field: 'route.rules',
        where: 'route.rules[1].inbound[0]',
        tag: 'lan',
        target: 'inbound',
        owner: undefined,
      },
    ])
  })

  test('each path leads to a page that can change it', () => {
    const field = (where: string, kind = 'missing') => review({ kind, where, target: {} })[0]?.field
    expect(field('dns.rules[0].server')).toBe('dns.rules')
    expect(field('dns.final')).toBe('dns.settings')
    expect(field('route.default_domain_resolver.server')).toBe('dns.settings')
    expect(field('outbounds[2].detour')).toBe('outbounds')
    expect(field('node_rules', 'managed')).toBe('node_rules')
    expect(field('ntp.detour')).toBe('config')
    // The inbound form does not show a field it does not know.
    expect(field('inbounds[0]', 'unrecognized')).toBe('config')
  })

  test('unknown kinds are dropped', () => {
    expect(review({ kind: 'future', where: 'inbounds[0]', target: {} })).toEqual([])
  })
})

describe('destinations', () => {
  test('every field leads to the page that edits it', () => {
    expect(destinationFor('route.final')).toBe('/dashboard/route/final-policy')
    expect(destinationFor('route.rules')).toBe('/dashboard/route/rules')
    expect(destinationFor('route.rule_set')).toBe('/dashboard/route/rule-sets')
    expect(destinationFor('dns.servers')).toBe('/dashboard/dns/servers')
  })
})

describe('groupProblems', () => {
  test('one group per page, route.final first, empty groups omitted', () => {
    const groups = groupProblems(parseConfigProblems(body))
    expect(groups.map((group) => group.field)).toEqual([
      'route.final',
      'route.rules',
      'dns.servers',
    ])
    expect(groups[0]!.to).toBe('/dashboard/route/final-policy')
    expect(groups[0]!.problems.map((problem) => problem.tag)).toEqual(['Other Nodes'])
  })
  test('no problems, no groups', () => {
    expect(groupProblems([])).toEqual([])
  })
})

describe('messageKey', () => {
  for (const [locale, configProblem] of Object.entries({ en, zh })) {
    test(`every field has a ${locale} title and button text`, () => {
      const { t } = createI18n({
        legacy: false,
        locale,
        messages: { [locale]: { configProblem } },
        missingWarn: false,
      }).global
      for (const field of PROBLEM_FIELDS) {
        for (const group of ['fields', 'fix']) {
          const key = `configProblem.${group}.${messageKey(field)}`
          expect(t(key)).not.toBe(key)
        }
      }
    })
  }
})
