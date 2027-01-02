import type { RouteRule, RuleSet } from './routeConfig'
// API Response Types
import type { DNSOptions } from './dns'
import type { Inbound as InboundType } from './inbound'
import type { Outbound } from './outbound'

export interface LogConfig {
  disabled?: boolean
  level?: string
  output?: string
  timestamp?: boolean
}

export interface ClashAPI {
  external_controller?: string
  external_ui?: string
  external_ui_download_url?: string
  external_ui_download_detour?: string
  secret?: string
  default_mode?: string
  access_control_allow_origin?: string[]
  access_control_allow_private_network?: boolean
}

export interface CacheFile {
  enabled?: boolean
  path?: string
  cache_id?: string
  store_fakeip?: boolean
  store_rdrc?: boolean
  rdrc_timeout?: string
}

export interface V2RayAPI {
  listen?: string
  stats?: V2RayStatsService
}

export interface V2RayStatsService {
  enabled?: boolean
  inbounds?: string[]
  outbounds?: string[]
  users?: string[]
}

export interface SingBoxConfig {
  log?: LogConfig
  experimental?: {
    clash_api?: ClashAPI
    cache_file?: CacheFile
    v2ray_api?: V2RayAPI
  }
  dns?: DNSOptions
  inbounds?: InboundType[]
  endpoints?: import('./endpoint').EndpointRef[]
  outbounds?: Outbound[]
  route?: {
    rules?: RouteRule[]
    rule_set?: RuleSet[]
    final?: string
    auto_detect_interface?: boolean
    override_android_vpn?: boolean
  }
}
