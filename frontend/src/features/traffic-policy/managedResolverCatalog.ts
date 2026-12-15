import type { ManagedPolicy, ManagedSnapshot } from './client'

export function observedSetKinds(policy: ManagedPolicy, snapshot: ManagedSnapshot) {
  const tags = policy.conditions.flatMap((c) => (c.kind === 'rule_set' ? c.values : []))
  if (!tags.length) return
  return Object.fromEntries(tags.map((tag) => [tag, snapshot.set_kinds?.[tag] ?? 'unknown']))
}

function editorContext(snapshot: ManagedSnapshot) {
  const { revision, config_revision, servers, dns_paths, ...context } = snapshot
  return JSON.stringify(context)
}

// Refresh selectable resolvers without rebasing a draft over concurrent policy or rule edits.
export function refreshResolverCatalog(previous: ManagedSnapshot, latest: ManagedSnapshot) {
  if (previous.revision === latest.revision) return previous
  if (editorContext(previous) === editorContext(latest)) return latest
  return { ...previous, servers: latest.servers, dns_paths: latest.dns_paths }
}

// A second rule set can be created while another policy is still a draft.
// Only advance the revision for an additive catalog change. Rule order,
// ownership, resolver defaults and the old sets' DNS scope must stay intact.
export function onlyAddedRuleSets(previous: ManagedSnapshot, latest: ManagedSnapshot) {
  const { revision, config_revision, rule_sets, set_kinds, ip_only_sets, ...context } = latest
  const tags = new Set(rule_sets)
  if (tags.size <= previous.rule_sets.length || !previous.rule_sets.every((tag) => tags.has(tag)))
    return false
  const {
    revision: oldRevision,
    config_revision: oldFile,
    rule_sets: oldSets,
    set_kinds: oldKinds,
    ip_only_sets: oldIPs,
    ...oldContext
  } = previous
  return (
    JSON.stringify(context) === JSON.stringify(oldContext) &&
    oldSets.every(
      (tag) =>
        oldKinds?.[tag] === set_kinds?.[tag] &&
        !!oldIPs?.includes(tag) === !!ip_only_sets?.includes(tag),
    )
  )
}
