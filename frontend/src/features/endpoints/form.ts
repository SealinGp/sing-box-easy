import type { Endpoint } from './client'
export const lines = (value?: string[] | string) =>
  Array.isArray(value) ? value.join(', ') : (value ?? '')
export const parseList = (v: string | number) =>
  String(v)
    .split(/[\s,，]+/)
    .filter(Boolean)
export const numeric = (v: string | number) => (v === '' ? undefined : Number(v))
export function supported(type: string, version?: string) {
  const match = version?.match(/^(?:v)?(\d+)\.(\d+)/)
  if (!match) return true
  return (
    Number(match[1]) > 1 ||
    (Number(match[1]) === 1 && Number(match[2]) >= (type === 'tailscale' ? 12 : 11))
  )
}
export function readJson(text: string): Endpoint {
  const value = JSON.parse(text)
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.type !== 'string' ||
    typeof value.tag !== 'string' ||
    (value.type === 'wireguard' &&
      ((value.private_key != null && typeof value.private_key !== 'string') ||
        (value.address != null &&
          typeof value.address !== 'string' &&
          !Array.isArray(value.address)) ||
        (value.peers != null &&
          (!Array.isArray(value.peers) ||
            value.peers.some(
              (p: unknown) =>
                !p ||
                typeof p !== 'object' ||
                Array.isArray(p) ||
                ('public_key' in p && typeof p.public_key !== 'string'),
            )))))
  )
    throw new Error('JSON')
  return value
}
export function problem(e: Endpoint) {
  if (!e.tag?.trim() || !e.type?.trim()) return 'needTag'
  if (e.type !== 'wireguard') return ''
  if (!lines(e.address).trim() || !e.private_key?.trim()) return 'needWire'
  if (e.peers?.some((p) => !p.public_key?.trim() || Boolean(p.address) !== Boolean(p.port)))
    return 'needPeer'
  return ''
}
export function payload(data: Endpoint): Endpoint {
  const copy = { ...data }
  if (copy.type === 'wireguard' && !copy.system) delete copy.name
  if (copy.type === 'tailscale' && !copy.exit_node) delete copy.exit_node_allow_lan_access
  return copy
}
