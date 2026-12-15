import type { RuleSet } from '../../shared/config/routeConfig'
import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { ManagedGroup } from './managedGroup'
export type { ManagedGroup } from './managedGroup'
export interface ManagedPolicy {
  id: string
  name: string
  group_id: string
  can_adopt?: boolean
  dns_match?: Record<string, unknown>
  dns_only?: boolean
  route_only_sets?: string[]
  dns_server?: string
  timeout?: number
  fallback?: 'strict' | 'general'
  outbound: string
  mode: 'or' | 'and'
  conditions: { kind: string; values: string[] }[]
  route_index: number
  dns_index: number
  prefix?: string
  route_members?: Record<string, unknown>[]
  dns_members?: Record<string, unknown>[]
  status?: 'synced' | 'modified' | 'missing' | 'missing_dependency'
}
export interface ManagedSnapshot {
  config_revision?: string
  dns_default?: {
    source: 'final' | 'first' | 'local' | 'invalid'
    tag: string
    type: string
    detour?: string
  }
  dns_repairs?: string[]
  set_kinds?: Record<string, string>
  ip_only_sets?: string[]
  dns_paths?: Record<string, string>
  dns_rcodes?: Record<string, string>
  recovery?: boolean
  revision: string
  groups: ManagedGroup[]
  policies: ManagedPolicy[]
  servers: string[]
  outbounds: string[]
  rule_sets: string[]
  route_rules: Record<string, unknown>[]
  dns_rules: Record<string, unknown>[]
}
export interface ManagedCommand {
  action: string
  expected_set_kinds?: Record<string, string>
  id?: string
  source_dns?: Record<string, unknown>[]
  dns_selection?: { start: number; count: number }
  route_selection?: { start: number; count: number }
  rule_set_edit?: { before: RuleSet; after: RuleSet }
  replacement?: string
  group?: ManagedGroup
  policy?: ManagedPolicy
  revision?: string
}
export interface ManagedReceipt {
  saved: boolean
  config_changed?: boolean
  restart_required: boolean
}
export interface ManagedPlan {
  config_changed?: boolean
  result_revision?: string
  revision: string
  command: ManagedCommand
  before: Record<string, unknown>
  after: Record<string, unknown>
  affected: string[]
}
export const trafficPolicyService = {
  async list() {
    return (await apiService.get<BasicResponse<ManagedSnapshot>>('/traffic-policies')).data.data
  },
  async plan(command: ManagedCommand) {
    return (await apiService.post<BasicResponse<ManagedPlan>>('/traffic-policies/plan', command))
      .data.data
  },
  async commit(command: ManagedCommand) {
    return (
      await apiService.post<BasicResponse<ManagedReceipt>>('/traffic-policies/commit', command)
    ).data.data
  },
  async impact(config: unknown) {
    return (
      await apiService.post<BasicResponse<{ revision: string; policies: ManagedPolicy[] }>>(
        '/traffic-policies/impact',
        config,
      )
    ).data.data
  },
}
