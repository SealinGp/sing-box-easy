import type { ManagedSnapshot } from '../services/trafficPolicy'

function editorContext(snapshot: ManagedSnapshot) {
  const { revision, servers, dns_paths, ...context } = snapshot
  return JSON.stringify(context)
}

// Refresh selectable resolvers without rebasing a draft over concurrent policy or rule edits.
export function refreshResolverCatalog(previous: ManagedSnapshot, latest: ManagedSnapshot) {
  if (previous.revision === latest.revision) return previous
  if (editorContext(previous) === editorContext(latest)) return latest
  return { ...previous, servers: latest.servers, dns_paths: latest.dns_paths }
}
