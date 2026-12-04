import { describe, expect, it } from 'bun:test'
import { ruleRows } from './policyRuleRows'
import { earlierDNSRules } from './policyDnsOrder'

describe('parallel DNS rule rows', () => {
  const match = { domain_suffix: ['example.org'] }
  const raw = [
    { ...match, action: 'evaluate', tag: 'x', server: 'one' },
    { ...match, action: 'evaluate', tag: 'unrelated', server: 'two' },
    { action: 'respond', race: true, match_response: 'unrelated', response_rcode: 'NOERROR' },
    { action: 'respond', race: true, match_response: 'x', response_rcode: 'NOERROR' },
    { ...match, action: 'reject', method: 'default', no_drop: true },
  ]
  it('keeps response order and folds the matching fallback', () => {
    expect(ruleRows(raw, [], 'dns')).toEqual([
      { index: 0, end: 5, servers: ['one', 'two'], owner: undefined },
    ])
  })
  it('keeps mismatched queries and interrupted response blocks separate', () => {
    expect(
      ruleRows([raw[0]!, { ...raw[1], domain_suffix: ['other'] }, ...raw.slice(2)], [], 'dns'),
    ).toHaveLength(5)
    expect(
      ruleRows(
        [...raw.slice(0, 2), { action: 'route', server: 'local' }, ...raw.slice(2)],
        [],
        'dns',
      ),
    ).toHaveLength(6)
  })
  it('finds earlier logical rules sharing a matcher', () => {
    const policy = { dns_index: 1, dns_members: [raw[0]!] }
    const prior = { type: 'logical', mode: 'and', rules: [match, { query_type: ['AAAA'] }] }
    expect(earlierDNSRules([prior, ...raw], policy).map((v) => v.index)).toEqual([0])
  })
})
