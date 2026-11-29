import type { ManagedPolicy } from '../services/trafficPolicy'

type Rule = Record<string, unknown>
const matchKeys = ['domain', 'domain_suffix', 'domain_keyword', 'rule_set'] as const

function terms(rule: Rule): string[] {
  const values = matchKeys.flatMap((key) =>
    [rule[key]]
      .flat()
      .filter((v): v is string => typeof v === 'string')
      .map((v) => key + '=' + v),
  )
  const children = Array.isArray(rule.rules) ? rule.rules.flatMap(terms) : []
  return [...values, ...children]
}

// List concrete overlaps only. Additional AND and query-type restrictions can
// still decide whether the earlier rule handles a particular query.
export function earlierDNSRules(
  rules: Rule[],
  policy: Pick<ManagedPolicy, 'dns_index' | 'dns_members'>,
) {
  const target = policy.dns_members?.[0]
  if (!target) return []
  const scope = new Set(terms(target))
  return rules.slice(0, policy.dns_index).flatMap((rule, index) => {
    const shared = terms(rule).filter((tag) => scope.has(tag))
    if (!shared.length) return []
    return [{ index, rule, shared }]
  })
}
