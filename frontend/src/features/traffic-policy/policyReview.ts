import { canonical, managedPolicyDraft } from './managedPolicyDraft'
import type { ManagedPolicy, ManagedSnapshot, ManagedPlan } from './client'
import { readDNSRuleDraft } from '../../shared/config/dnsRuleDraft'

export function changedSections(before: ManagedSnapshot, after: ManagedSnapshot) {
  const areas = {
    policy: ['policies'],
    dns: ['dns_default', 'dns_paths', 'dns_rcodes', 'dns_rules', 'groups', 'servers'],
    route: ['route_rules'],
    sets: ['rule_sets', 'set_kinds'],
    outbound: ['outbounds'],
  } as const
  const labels = Object.entries(areas)
    .filter(([, keys]) => keys.some((k) => canonical(before[k]) !== canonical(after[k])))
    .map(([label]) => label)
  return labels.length ? labels : ['other']
}

export interface EditableCondition {
  kind: string
  value: string
}
function editable(source: ManagedPolicy, snapshot: ManagedSnapshot) {
  const draft = managedPolicyDraft(source, snapshot)
  if (draft.dns_match) draft.dns_match = readDNSRuleDraft(draft.dns_match)
  return draft
}
export function mergePolicy(
  before: ManagedSnapshot,
  latest: ManagedSnapshot,
  mine: ManagedPolicy,
  conditions: EditableCondition[],
  keep?: boolean,
) {
  const original = before.policies.find((p) => p.id === mine.id)
  const current = latest.policies.find((p) => p.id === mine.id)
  if (!mine.id) return { draft: mine, conditions, conflicts: [] }
  if (!original || !current || current.status !== 'synced') return
  const base = editable(original, before)
  const draft = editable(current, latest)
  const conflicts: string[] = []
  const choose = (key: string, old: unknown, local: unknown, remote: unknown) => {
    if (canonical(old) === canonical(local)) return false
    if (canonical(old) !== canonical(remote) && canonical(local) !== canonical(remote)) {
      conflicts.push(key)
      return keep === true
    }
    return true
  }
  // Resolver, tuning and custom matching form one decision. Never mix halves from two edits.
  const groups: [string, (keyof ManagedPolicy)[]][] = [
    ['policyName', ['name']],
    ['outbound', ['outbound']],
    ['routeOrder', ['route_index']],
    ['dnsOrder', ['dns_index']],
    ['dnsMatch', ['group_id', 'dns_server', 'timeout', 'fallback', 'dns_match', 'route_only_sets']],
  ]
  for (const [label, keys] of groups) {
    const values = (p: ManagedPolicy) => keys.map((k) => p[k])
    if (choose(label, values(base), values(mine), values(draft))) {
      for (const k of keys) Object.assign(draft, { [k]: mine[k] })
    }
  }
  const rows = (p: ManagedPolicy) =>
    p.conditions.map((c) => ({ kind: c.kind, value: c.values.join('\n') }))
  const keepRows = choose(
    'conditions',
    [base.mode, rows(base)],
    [mine.mode, conditions.map(({ kind, value }) => ({ kind, value }))],
    [draft.mode, rows(draft)],
  )
  if (keepRows) draft.mode = mine.mode
  return { draft, conditions: keepRows ? conditions : rows(draft), conflicts }
}

export function matchesSubmission(plan: ManagedPlan, latest: ManagedSnapshot) {
  return !!plan.result_revision && !latest.recovery && latest.revision === plan.result_revision
}

export function technicalRules(value: unknown) {
  return JSON.stringify(
    value,
    (key, item) =>
      /password|secret|token|private_key|authorization|headers/i.test(key) ? '•••' : item,
    2,
  )
}

export function ruleDelta(plan: ManagedPlan, section: 'dns' | 'route') {
  const keys = (v: Record<string, unknown>) =>
    ((v[section] as { rules?: unknown[] })?.rules ?? []).map(canonical)
  const a = keys(plan.before),
    b = keys(plan.after)
  const counts = new Map<string, number>()
  for (const k of a) counts.set(k, (counts.get(k) ?? 0) + 1)
  let added = 0
  for (const k of b) {
    const n = counts.get(k) ?? 0
    if (n) counts.set(k, n - 1)
    else added++
  }
  return {
    added,
    removed: a.length - b.length + added,
    reordered: !added && a.length === b.length && a.some((v, i) => b[i] !== v),
  }
}
