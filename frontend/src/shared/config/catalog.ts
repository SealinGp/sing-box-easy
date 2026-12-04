import { inject, type InjectionKey, type Ref } from 'vue'
import type { RuleSet } from './routeConfig'
import type { DNSOptions, DNSServerOptions } from './dns'
import type { Outbound } from './outbound'
import type { Inbound } from './inbound'
import type { EndpointRef } from './endpoint'

export interface ConfigCatalog {
  outbounds: Readonly<Ref<Outbound[]>>
  endpoints: Readonly<Ref<EndpointRef[]>>
  outboundsLoading: Readonly<Ref<boolean>>
  dnsServers: Readonly<Ref<DNSServerOptions[]>>
  ruleSets: Readonly<Ref<RuleSet[]>>
  fetchOutbounds(): Promise<unknown>
  fetchDNSServers(): Promise<unknown>
  fetchRuleSets(): Promise<unknown>
  ensureRuleSets(): Promise<unknown>
  readInbounds(): Promise<Inbound[]>
  readDns(): Promise<DNSOptions>
  readServers(): Promise<DNSServerOptions[]>
  readOutbounds(): Promise<Outbound[]>
}

export const configCatalogKey: InjectionKey<() => ConfigCatalog> = Symbol('config-catalog')

export function useConfigCatalog() {
  const catalog = inject(configCatalogKey)
  if (!catalog) throw new Error('Configuration editors require a catalog provider')
  return catalog()
}
