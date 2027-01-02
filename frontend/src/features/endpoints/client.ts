import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { EndpointRef } from '../../shared/config/endpoint'
export interface EndpointSummary extends EndpointRef {
  address: string[] | null
  listen_port: number
  peers: number
  references: { path: string; owner: { kind: string; tag: string } }[] | null
  groups: string[] | null
}
export interface Peer {
  address?: string
  port?: number
  public_key?: string
  pre_shared_key?: string
  allowed_ips?: string[] | string
  persistent_keepalive_interval?: number
}
export interface Endpoint extends EndpointRef {
  address?: string[] | string
  listen_port?: number
  private_key?: string
  mtu?: number
  peers?: Peer[]
  system?: boolean
  name?: string
  auth_key?: string
  control_url?: string
  hostname?: string
  state_directory?: string
  accept_routes?: boolean
  advertise_routes?: string[]
  advertise_exit_node?: boolean
  exit_node?: string
  exit_node_allow_lan_access?: boolean
  ephemeral?: boolean
  detour?: string
}
const url = (tag: string) => '/endpoints/' + encodeURIComponent(tag)
export const endpoints = {
  async list() {
    return (await apiService.get<BasicResponse<EndpointSummary[]>>('/endpoints')).data.data
  },
  async detail(tag: string) {
    return (await apiService.get<BasicResponse<Endpoint>>(url(tag))).data.data
  },
  save(data: Endpoint, old?: string) {
    return old ? apiService.put(url(old), data) : apiService.post('/endpoints', data)
  },
  remove(tag: string) {
    return apiService.delete(url(tag))
  },
}
