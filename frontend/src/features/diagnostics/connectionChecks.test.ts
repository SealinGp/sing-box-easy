import { test, expect } from 'bun:test'
import { compareDns, compareRoute, inputs } from './connectionChecks'
import type { DnsProbeResult } from './dnsprobe'
import type { RouteProbeResult } from './routeprobe'

const sample = {
  host: 'web.test.',
  destination_ip: '2001:db8::2',
  destination_port: '443',
  network: 'UDP',
  inbound: 'mixed/home/a',
  source_ip: '192.0.2.2',
  chains: ['choice', 'exit'],
}

test('only replay captured route metadata and query one family', () => {
  expect(inputs(sample)).toEqual({
    dns: { domain: 'web.test', type: 'AAAA', compare_servers: false },
    route: {
      destination: 'web.test',
      destination_ip: '2001:db8::2',
      port: 443,
      network: 'udp',
      inbound: 'home/a',
      source_ip: '192.0.2.2',
    },
  })
  expect(inputs({ ...sample, host: '192.0.2.9', destination_port: '' })).toEqual({
    dns: undefined,
    route: undefined,
  })
  expect(inputs({ ...sample, inbound: 'mixed' }).route?.inbound).toBeUndefined()
  expect(inputs({ ...sample, host: '', network: 'icmp' }).route).toBeUndefined()
})
test('compare the rule-selected outbound, withhold verdicts for uncertain simulations', () => {
  const result = {
    ip: '2001:db8::2',
    exact: true,
    outbound: 'choice',
    action: 'route',
  } as RouteProbeResult
  expect(compareRoute(sample, result)).toBe('sameRoute')
  expect(compareRoute(sample, { ...result, ip: '192.0.2.5' })).toBe('uncertain')
  expect(compareRoute(sample, { ...result, outbound: 'exit' })).toBe('differentRoute')
  expect(compareRoute(sample, { ...result, exact: false })).toBe('uncertain')
  expect(compareRoute(sample, { ...result, action: 'reject' })).toBe('uncertain')
})
test('normalize IPv6 and keep empty answers inconclusive', () => {
  const result = {
    query_type: 'AAAA',
    live: { status: 0, answers: [{ type: 'AAAA', data: '2001:0db8::2' }] },
  } as DnsProbeResult
  expect(compareDns(sample, result).verdict).toBe('sameDns')
  expect(compareDns({ ...sample, destination_ip: '2001:db8::3' }, result).verdict).toBe(
    'differentDns',
  )
  expect(compareDns(sample, { ...result, live: undefined }).verdict).toBe('uncertain')
})
