import type { ManagedSnapshot, ManagedPolicy } from './client'
import { ruleRows } from './policyRuleRows'
import { canonical } from './managedPolicyDraft'

type Rule = Record<string, unknown>
type Target = Pick<ManagedPolicy, 'id' | 'name'>
export interface RuleSetLinks {
  policies: Target[]
  route: number[]
  dns: number[]
}

function collect(rule: Rule, tags: Set<string>) {
  for (const tag of [rule.rule_set].flat()) if (typeof tag === 'string') tags.add(tag)
  if (Array.isArray(rule.rules))
    for (const child of rule.rules) if (child && typeof child === 'object') collect(child, tags)
}

export function ruleSetReferences(snapshot: ManagedSnapshot) {
  const links = new Map<string, RuleSetLinks>()
  if (snapshot.recovery) return links
  for (const tag of snapshot.rule_sets) links.set(tag, { policies: [], route: [], dns: [] })
  for (const p of snapshot.policies) {
    const tags = new Set(p.conditions.filter((c) => c.kind === 'rule_set').flatMap((c) => c.values))
    if (p.dns_match) collect(p.dns_match, tags)
    for (const r of [...(p.route_members ?? []), ...(p.dns_members ?? [])]) collect(r, tags)
    for (const tag of tags) links.get(tag)?.policies.push({ id: p.id, name: p.name })
  }
  for (const section of ['route', 'dns'] as const) {
    const rules = section === 'dns' ? snapshot.dns_rules : snapshot.route_rules
    for (const row of ruleRows(rules, snapshot.policies, section)) {
      if (row.owner && !row.partial) continue
      const tags = new Set<string>()
      for (const r of rules.slice(row.index, row.end)) collect(r, tags)
      for (const tag of tags) {
        if (row.partial) links.delete(tag)
        else links.get(tag)?.[section].push(row.index + 1)
      }
    }
  }
  return links
}

export function traceOwner(
  snapshot: ManagedSnapshot,
  fingerprint: string,
  index: number,
): Target | undefined {
  if (snapshot.recovery || !fingerprint || snapshot.config_revision !== fingerprint) return
  const rules = snapshot.route_rules.map(canonical)
  const owners = snapshot.policies.filter((p) => {
    const members = p.route_members?.map(canonical)
    if (!members?.length || p.status !== 'synced') return false
    const positions = rules.flatMap((r, i) =>
      r === members[0] && members.every((item, j) => rules[i + j] === item) ? [i] : [],
    )
    return (
      positions.length === 1 && positions[0]! <= index && positions[0]! + members.length > index
    )
  })
  const owner = owners.length === 1 ? owners[0] : undefined
  if (owner) return { id: owner.id, name: owner.name }
}
