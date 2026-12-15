import { dnsConditionKeys } from '../../shared/config/rules/dnsRulePresentation'
import type { ManagedSnapshot } from './client'
import { ruleRows } from './policyRuleRows'

type Rule = Record<string, unknown>

export interface FallbackStep {
  index: number
  rule: Rule
  servers: string[]
  outcome: 'continue' | 'reject' | 'stop' | 'unknown'
}

// Describe only unconditional steps. A rule-set name alone cannot tell us
// which conditional rules will handle a particular query.
export function dnsFallback(snapshot: ManagedSnapshot) {
  const rules = snapshot.dns_rules
  const steps: FallbackStep[] = []
  let reliable = !!snapshot.dns_default && snapshot.dns_default.source !== 'invalid'
  for (const row of ruleRows(rules, snapshot.policies, 'dns')) {
    const rule = rules[row.index]!
    if (rule.invert || rule.type === 'logical' || rule.rules || dnsConditionKeys(rule).length)
      continue
    const action = rule.action || 'route'
    if (action === 'route-options') continue
    // Old cores turn routes to rcode:// entries into predefined responses.
    // Keep the raw rule intact for ownership checks and diff previews.
    if (action === 'route' && typeof rule.server === 'string') {
      const rcode = snapshot.dns_rcodes?.[rule.server]
      if (typeof rcode === 'string') {
        steps.push({
          index: row.index,
          rule: { action: 'predefined', rcode },
          servers: [],
          outcome: 'stop',
        })
        break
      }
    }
    const servers =
      action === 'route' && typeof rule.server === 'string' ? [rule.server] : row.servers
    let outcome: FallbackStep['outcome'] = 'unknown'
    if (action === 'evaluate' && row.end > row.index + 1) {
      outcome = rules[row.end - 1]?.action === 'reject' ? 'reject' : 'continue'
    } else if (
      action === 'reject' ||
      action === 'predefined' ||
      (action === 'route' && servers.length)
    ) {
      outcome = 'stop'
    }
    if (outcome === 'unknown' || servers.some((tag) => !snapshot.servers.includes(tag)))
      reliable = false
    steps.push({ index: row.index, rule, servers, outcome })
    if (outcome === 'stop' || outcome === 'reject') break
  }
  return { steps, reliable, position: steps[0]?.index ?? rules.length }
}
