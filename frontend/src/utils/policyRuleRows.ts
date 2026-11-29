import type { ManagedPolicy } from '../services/trafficPolicy'
import { canonical } from './managedPolicyDraft'

type Rule = Record<string, unknown>

export interface RuleRow {
  index: number
  end: number
  owner?: ManagedPolicy
  partial?: boolean
  servers: string[]
}

// Match whole contiguous blocks. A stored insertion index is never proof of ownership.
export function ruleRows(rules: Rule[], policies: ManagedPolicy[], section: 'dns' | 'route') {
  const keys = rules.map(canonical)
  const owners = new Map<number, { policy: ManagedPolicy; length: number }>()
  for (const policy of policies) {
    const members = policy[section === 'dns' ? 'dns_members' : 'route_members']?.map(canonical)
    if (!members?.length) continue
    const matches = keys.flatMap((key, i) =>
      key === members[0] && members.every((m, j) => keys[i + j] === m) ? [i] : [],
    )
    if (matches.length === 1) owners.set(matches[0]!, { policy, length: members.length })
  }
  const partial = new Map<number, ManagedPolicy>()
  for (const policy of policies.filter((p) => p.status === 'modified' || p.status === 'missing')) {
    const members = policy[section === 'dns' ? 'dns_members' : 'route_members'] ?? []
    const expected = new Set(members.map(canonical))
    const tags = new Set(members.map((m) => m.tag).filter((tag) => typeof tag === 'string'))
    rules.forEach((r, i) => {
      if (
        expected.has(keys[i]!) ||
        (typeof r.tag === 'string' && tags.has(r.tag)) ||
        (typeof r.match_response === 'string' && tags.has(r.match_response))
      )
        partial.set(i, policy)
    })
  }
  const rows: RuleRow[] = []
  for (let i = 0; i < rules.length; ) {
    const owner = owners.get(i)
    const length =
      owner?.length ?? (section === 'dns' && !partial.has(i) ? parallelLength(rules, i) : 1)
    const end = i + length
    rows.push({
      index: i,
      end,
      owner: owner?.policy ?? partial.get(i),
      ...(partial.has(i) && !owner ? { partial: true } : {}),
      servers: rules
        .slice(i, end)
        .filter((r) => r.action === 'evaluate')
        .map((r) => String(r.server)),
    })
    i = end
  }
  return rows
}

function parallelLength(rules: Rule[], start: number) {
  const tags = new Set<string>()
  let i = start
  let matcher = ''
  for (; rules[i]?.action === 'evaluate'; i++) {
    const { action, server, tag, timeout, ...conditions } = rules[i]!
    if (typeof tag !== 'string' || !tag || tags.has(tag) || typeof server !== 'string') return 1
    const key = canonical(conditions)
    if (i > start && key !== matcher) break
    matcher = key
    tags.add(tag)
  }
  if (tags.size < 2) return 1
  while (tags.size) {
    const r = rules[i++]
    if (
      r?.action !== 'respond' ||
      r.race !== true ||
      r.response_rcode !== 'NOERROR' ||
      Object.keys(r).length !== 4 ||
      !tags.delete(String(r.match_response))
    )
      return 1
  }
  const { action, method, no_drop, ...conditions } = rules[i] ?? {}
  if (action === 'reject' && canonical(conditions) === matcher) i++
  return i - start
}
