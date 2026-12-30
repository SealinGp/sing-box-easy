import type { Inbound } from './inbound'
import type { EndpointRef } from './endpoint'

export interface TagOption {
  value: string
  label: string
}

/** Inbound types that accept connections handed over by a listen `detour`. */
const INJECTABLE = new Set([
  'mixed',
  'socks',
  'http',
  'shadowsocks',
  'vmess',
  'trojan',
  'shadowtls',
  'vless',
  'anytls',
  'snell',
])

export function inboundOptions(
  inbounds: readonly Pick<Inbound, 'tag' | 'type'>[],
  options: {
    injectableOnly: boolean
    exclude?: unknown
    endpoints: readonly EndpointRef[]
    endpointLabel: (tag: string, type: string) => string
  },
): TagOption[] {
  const found = inbounds
    .filter(({ tag }) => tag && tag !== options.exclude)
    .filter(({ type }) => !options.injectableOnly || INJECTABLE.has(type))
    .map(({ tag, type }) => ({
      value: tag,
      label: options.injectableOnly ? tag : `${tag} · ${type}`,
    }))
  const known = new Set(found.map(({ value }) => value))
  return [
    ...found,
    ...options.endpoints
      .filter(({ tag }) => tag && !known.has(tag))
      .map(({ tag, type }) => ({
        value: tag,
        label: options.endpointLabel(tag, type || 'endpoint'),
      })),
  ]
}
