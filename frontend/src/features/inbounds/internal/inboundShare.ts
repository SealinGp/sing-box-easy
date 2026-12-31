import { apiService } from '../../../shared/runtime/http'
import type { BasicResponse } from '../../../shared/runtime/envelope'
import type { Inbound } from '../../../shared/config/inbound'

interface Source {
  tag: string
  type: string
  listen?: string
  listen_port?: number
  users?: { name?: string; username?: string }[]
  managed?: boolean
  destinations?: unknown
  tls?: { ech?: { enabled?: boolean }; client_authentication?: string }
}

export function shareDraft(inbound: Inbound, selection: string[], server: string) {
  const source: Source = inbound as Source
  const supported = [
    'vmess',
    'vless',
    'shadowsocks',
    'socks',
    'mixed',
    'http',
    'hysteria',
    'hysteria2',
    'tuic',
    'trojan',
    'anytls',
  ]
  let reason = ''
  if (!supported.includes(source.type)) reason = 'clientExport.unsupported'
  else if (!source.listen_port) reason = 'clientExport.portRequired'
  else if (source.type === 'shadowsocks' && (source.managed || source.destinations))
    reason = 'clientExport.specialShadowsocks'
  else if (source.tls?.ech?.enabled) reason = 'clientExport.ech'
  else if (source.tls?.client_authentication && source.tls.client_authentication !== 'no')
    reason = 'clientExport.clientCertificate'
  return {
    tag: source.tag,
    type: source.type,
    users: source.users ?? [],
    server:
      source.listen && !['::', '0.0.0.0', '::1', '127.0.0.1'].includes(source.listen)
        ? source.listen
        : server,
    port: source.listen_port,
    user: 0,
    reason,
    selected: selection.length ? selection.includes(source.tag) : !reason,
  }
}

export function shareableSelection(rows: ReturnType<typeof shareDraft>[]) {
  return rows.filter((row) => row.selected && !row.reason)
}

export interface ShareTicket {
  id: string
  key: string
  expires_at: string
}

export async function createShare(rows: ReturnType<typeof shareDraft>[]) {
  const items = rows.map(({ tag, server, port, user }) => ({
    tag,
    server: server.trim(),
    port,
    user,
  }))
  return (await apiService.post<BasicResponse<ShareTicket>>('/node-shares', { items })).data.data
}

export async function revokeShare(id: string) {
  await apiService.delete('/node-shares/' + encodeURIComponent(id))
}

export async function createQuickInbound(type: string) {
  return (
    await apiService.post<BasicResponse<{ tag: string; type: string; listen_port: number }>>(
      '/inbounds/quick',
      { type },
    )
  ).data.data
}
