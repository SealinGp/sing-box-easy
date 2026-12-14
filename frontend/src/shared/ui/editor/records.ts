export interface EditorRecord {
  id: string
  title: string
  detail?: string
  type?: string
  // Kept in memory only. Indexed API addresses can move after a deletion.
  draftKey?: string
  hiddenFromNavigator?: boolean
  source: unknown
  select: () => void
}

export function taggedRecords<T extends { tag: string }>(
  items: readonly T[],
  select: (item: T) => void,
  label?: (tag: string) => string,
): EditorRecord[] {
  return items.map((item) => {
    const record = item as Record<string, unknown>
    const address = record.server ?? record.listen ?? record.path
    const port = record.server_port ?? record.listen_port
    return {
      id: item.tag,
      title: label?.(item.tag) || item.tag,
      detail:
        typeof address === 'string'
          ? String(protect('path', address)) + (port ? ':' + port : '')
          : item.tag,
      type: String(record.type ?? ''),
      source: item,
      select: () => select(item),
    }
  })
}

// Respect the same ownership and grouping boundaries as the page. The
// original index is also the revision-checked API address, even after search.
export function ruleRecords<T extends object>(
  rules: readonly T[],
  keys: readonly string[],
  rows: readonly { index: number; end: number; owner?: unknown }[],
  outcome: (rule: T) => string,
  edit: (index: number, rule: T) => void,
): EditorRecord[] {
  const records: EditorRecord[] = []
  for (const row of rows) {
    if (row.owner) continue
    // Group members are editable from the native DNS fallback, but should
    // never become individual destinations in the sidebar.
    for (let index = row.index; index < row.end; index++) {
      const rule = rules[index]
      if (!rule) continue
      const record = ruleRecord(rule, index, outcome(rule), () => edit(index, rule))
      record.draftKey = keys[index]
      record.hiddenFromNavigator = row.end - row.index > 1
      records.push(record)
    }
  }
  return records
}

function ruleRecord<T extends object>(
  rule: T,
  index: number,
  outcome: string,
  select: () => void,
): EditorRecord {
  const source = rule as Record<string, unknown>
  const summary = [
    'domain',
    'domain_suffix',
    'domain_keyword',
    'rule_set',
    'ip_cidr',
    'inbound',
    'process_name',
    'network',
    'protocol',
    'query_type',
    'port',
  ]
    .map((key) => source[key])
    .find((value) => (Array.isArray(value) ? value.length : !!value))
  const match = Array.isArray(summary) ? summary.join(', ') : String(summary ?? '')
  return {
    id: String(index),
    title: `#${index + 1}  ${match || outcome}`,
    detail: match ? outcome : undefined,
    type: String(source.action ?? 'route'),
    source,
    select,
  }
}

function protect(key: string, value: unknown): unknown {
  if (value == null || value === '') return value
  if (
    /pass(word|phrase)?|secret|token|auth|uuid|(?:^|[_-])key$|(?:private|pre_shared|public|api)[_-]?key|short[_-]?id|client[_-]?id|credential|cookie|headers?|(?:^|_)url$|certificate|(?:^|_)psk$|^id$/i.test(
      key,
    )
  )
    return '••••••'
  if (typeof value === 'string') {
    // Hysteria v1 uses the string itself as a password. Hysteria2 stores an
    // object whose non-secret fields (such as the type) can still be shown.
    if (key === 'obfs' || value.includes('PRIVATE KEY')) return '••••••'
    // A request target need not have a scheme. Mask the whole value instead
    // of guessing which query parameter names the provider uses for secrets.
    if (value.includes('://')) return '••••••'
    const requestTarget = /(?:^|_)path$/i.test(key) || /^(?:\.{0,2}\/|[?#])/.test(value)
    if (requestTarget && /[?#]|%(?:3f|23)|;[^/]*=/i.test(value)) return '••••••'
    if (/(?:[?#]|%(?:3f|23))[^#?]*=/i.test(value)) return '••••••'
  }
  if (Array.isArray(value)) return value.map((item) => protect(key, item))
  if (typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, protect(k, v)]))
  return value
}

export function previewJSON(value: unknown) {
  return JSON.stringify(protect('', value), null, 2)
}

export function changedFields(before: object, after: object) {
  const old = before as Record<string, unknown>,
    next = after as Record<string, unknown>
  return [...new Set([...Object.keys(old), ...Object.keys(next)])]
    .filter((key) => JSON.stringify(old[key]) !== JSON.stringify(next[key]))
    .map((key) => ({
      key,
      before: JSON.stringify(protect(key, old[key])),
      after: JSON.stringify(protect(key, next[key])),
    }))
}
