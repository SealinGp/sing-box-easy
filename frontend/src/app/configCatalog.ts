import { storeToRefs } from 'pinia'
import type { ConfigCatalog } from '../shared/config/catalog'
import { useOutboundsStore } from '../features/outbounds/store'
import { useDNSStore } from '../features/dns/store'
import { useRouteStore } from '../features/routing/store'
import { inboundService } from '../features/inbounds/client'
import { outboundService } from '../features/outbounds/client'
import { dnsService } from '../features/dns/client'

export function configCatalog(): ConfigCatalog {
  const outbound = useOutboundsStore()
  const dns = useDNSStore()
  const routing = useRouteStore()
  const { outbounds, endpoints, loading: outboundsLoading } = storeToRefs(outbound)
  return {
    outbounds,
    endpoints,
    outboundsLoading,
    dnsServers: storeToRefs(dns).dnsServers,
    ruleSets: storeToRefs(routing).ruleSets,
    fetchOutbounds: outbound.fetchOutbounds,
    fetchDNSServers: dns.fetchDNSServers,
    fetchRuleSets: routing.fetchRuleSets,
    ensureRuleSets: routing.ensureRuleSets,
    readInbounds: async () => (await inboundService.getInbounds()).data.inbounds,
    readDns: async () => (await dnsService.getDNS()).data,
    readServers: async () => (await dnsService.getDNSServers()).data.servers,
    readOutbounds: async () => (await outboundService.getOutbounds()).data.outbounds,
  }
}
