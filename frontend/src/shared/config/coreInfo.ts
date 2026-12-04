export interface CoreInfo {
  version: string
  supported: boolean
  minimum: string
  maximum_tested: string
  capabilities: {
    dns_evaluate: boolean
    dns_respond: boolean
    dns_race: boolean
    dns_match_response: boolean
    dns_optimistic: boolean
    /** Route rule matchers added in sing-box 1.14.0. */
    route_source_mac_address: boolean
    route_source_hostname: boolean
  }
}
