import type { RouteProbeRequest, RouteProbeResult } from './routeprobe'
import type { DnsProbeRequest, DnsProbeResult } from './dnsprobe'

export interface ConnectionSample {
  host: string
  destination_ip: string
  destination_port: string
  inbound: string
  source_ip: string
  network: string
  chains: string[]
}

function ipKey(value: string) {
  if (!value.includes(':')) return value
  try {
    return new URL('http://[' + value + ']/').hostname
  } catch {
    return ''
  }
}

export function inputs(sample: ConnectionSample) {
  const host = sample.host.trim().replace(/\.$/, '')
  const domain = host && !host.includes(':') && !/^\d+(\.\d+){3}$/.test(host) ? host : ''
  const destination = domain || sample.destination_ip || host
  const port = Number(sample.destination_port)
  const network = sample.network.toLowerCase()
  const separator = sample.inbound.indexOf('/')
  const inbound = separator < 0 ? '' : sample.inbound.slice(separator + 1)
  // Never substitute the simulator's default TCP/443 for missing evidence.
  const route: RouteProbeRequest | undefined =
    destination &&
    ['tcp', 'udp'].includes(network) &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65535
      ? {
          destination,
          destination_ip: domain && sample.destination_ip ? sample.destination_ip : undefined,
          port,
          network,
          inbound: inbound || undefined,
          source_ip: sample.source_ip || undefined,
        }
      : undefined
  const dns: DnsProbeRequest | undefined = domain
    ? { domain, type: sample.destination_ip.includes(':') ? 'AAAA' : 'A', compare_servers: false }
    : undefined
  return { dns, route }
}

export function compareRoute(sample: ConnectionSample, result: RouteProbeResult) {
  if (sample.destination_ip && (!result.ip || ipKey(result.ip) !== ipKey(sample.destination_ip)))
    return 'uncertain'
  if (!result.exact || !result.outbound || !sample.chains[0] || result.action !== 'route')
    return 'uncertain'
  return sample.chains[0] === result.outbound ? 'sameRoute' : 'differentRoute'
}

export function compareDns(sample: ConnectionSample, result: DnsProbeResult) {
  const records =
    result.live?.answers?.filter((a) => a.type === result.query_type).map((a) => a.data) ?? []
  const ip = ipKey(sample.destination_ip)
  if (!ip || result.live?.status !== 0 || !records.length) return { records, verdict: 'uncertain' }
  return { records, verdict: records.some((a) => ipKey(a) === ip) ? 'sameDns' : 'differentDns' }
}
