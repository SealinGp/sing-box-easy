import type { Client, Preview } from './client'
import type { RuleSet } from '../routeConfig'

export function suggestName(clients: Client[], routed = false) {
  const names = new Set(clients.map((c) => c.tag))
  const base = routed ? 'rules-via-outbound' : 'rules-direct'
  let tag = base
  for (let i = 2; names.has(tag); i++) tag = base + '-' + i
  return tag
}

export function previewText(p: Preview) {
  const lines: string[] = []
  if (p.mode === 'create' || p.mode === 'client') {
    lines.push('+ http_clients[] = ' + JSON.stringify({ ...p.client, engine: 'go' }))
  }
  const client = p.mode === 'inline' ? { engine: 'go', detour: p.client.detour } : p.client.tag
  for (const e of p.edits) {
    lines.push(
      '- ' + e.path + '.download_detour = ' + JSON.stringify(p.source),
      '+ ' + e.path + '.http_client = ' + JSON.stringify(client),
    )
  }
  return lines.join('\n')
}

export type ClientMode = 'keep' | 'inline' | 'existing' | 'default'
export function applyClient(
  draft: RuleSet,
  original: RuleSet,
  mode: ClientMode,
  name: string,
  detour: string,
) {
  delete draft.download_detour
  delete draft.http_client
  if (mode === 'keep') {
    if (original.download_detour) draft.download_detour = original.download_detour
    if (original.http_client !== undefined) draft.http_client = original.http_client
  } else if (mode === 'existing') {
    draft.http_client = name
  } else if (mode === 'inline') {
    const client = {
      engine: 'go',
      ...(typeof original.http_client === 'object' ? original.http_client : {}),
    }
    if (detour) client.detour = detour
    else delete client.detour
    draft.http_client = client
  }
}

// Never serialize a hidden download control after switching to a local file.
export function ruleSetPayload(form: RuleSet, original?: RuleSet): RuleSet {
  const result = { ...form, tag: form.tag.trim() }
  const preserve = original && result.type === original.type && result.path === original.path
  if (result.type === 'local') {
    delete result.url
    delete result.initial_path
    delete result.http_client
    delete result.download_detour
    delete result.update_interval
    if (!preserve) result.format = result.path?.endsWith('.srs') ? 'binary' : 'source'
  } else if (!preserve) delete result.path
  return result
}
