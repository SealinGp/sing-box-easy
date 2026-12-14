import { apiService } from '../../runtime/http'
import type { BasicResponse } from '../../runtime/envelope'

export interface Client {
  tag: string
  detour?: string
}
export interface Target {
  tag: string
  type: string
  bare: boolean
}
export type EntityKind = 'inbound' | 'outbound' | 'dns'
export interface Impact {
  revision: string
  consumers: { target: { kind: string; tag: string }; path: string; implicit?: boolean }[]
  owners: string[]
  opaque: boolean
}

export interface RevisionEvent {
  at: number
  kind: string
  revision?: string
  previous?: string
  backup?: number
  sections?: string[]
  paths?: string[]
  more?: boolean
}

export interface Revisions {
  saved: string
  active?: string
  state: 'pending' | 'applied' | 'stopped' | 'unknown'
  started?: number
  change?: RevisionEvent
  launch?: RevisionEvent
}

export interface Options {
  entities?: Partial<Record<EntityKind, string[] | null>>
  revision: string
  clients: Client[]
  targets: Target[]
  groups: { source: string; count: number }[]
  default: string
  can_write: boolean
}
export type Mode = 'create' | 'inline' | 'existing' | 'client' | 'rename' | 'migration'
export interface Draft {
  choice?: 'preserve' | 'persist'
  kind?: EntityKind
  mode: Mode
  revision: string
  name: string
  source: string
  detour: string
}
export interface Preview {
  manual?: boolean
  id?: string
  candidate: string
  revision: string
  mode: Mode
  client: Client
  source?: string
  version: string
  warnings: number
  new_default: boolean
  inherited?: string[]
  groups?: string[]
  selected?: Record<string, string>
  edits: { before?: string; after?: string; path: string; tags: string[]; consumers?: string[] }[]
}
export interface ChangeStatus {
  mode?: Mode
  id: string
  state: 'pending' | 'verified' | 'failed' | 'rolled_back' | 'stale'
  backup: number
  failure?: string
  pid?: number
  checked_controller: boolean
}
async function get<T>(path: string) {
  return (await apiService.get<BasicResponse<T>>('/changes/' + path)).data.data
}
async function post<T>(path: string, body: unknown) {
  return (await apiService.post<BasicResponse<T>>('/changes/' + path, body, { timeout: 90000 }))
    .data.data
}
export const changes = {
  impact: (kind: EntityKind, tag: string) => post<Impact>('impact', { kind, tag }),
  revisions: () => get<Revisions>('revisions'),
  options: () => get<Options>('options'),
  current: () => get<ChangeStatus>('current'),
  preview: (draft: Draft) => post<Preview>('plan', draft),
  commit: (id: string, accept: boolean) =>
    post<ChangeStatus>(id + '/commit', { accept_default: accept }),
  activate: (id: string) => post<ChangeStatus>(id + '/activate', {}),
}
