import { expect, test } from 'bun:test'
import { parseDNSServerJson } from './dnsServerJson'

test('pasting a hosts server preserves tags, mappings, address lists and additional fields', () => {
  const server = {
    type: 'hosts',
    tag: 'dns_lan',
    predefined: { 'nas.example': '192.168.1.3', 'dual.example': ['192.168.1.4', 'fd00::4'] },
    path: ['custom.hosts'],
  }
  expect(parseDNSServerJson(JSON.stringify(server))).toEqual(server)
})

test('accepts other server types and rejects invalid JSON, envelopes and unsupported types', () => {
  expect(parseDNSServerJson('{"type":"udp","server":"1.1.1.1"}').server).toBe('1.1.1.1')
  for (const text of ['{', 'null', '[]', '{"servers":[]}', '{"type":"unknown"}']) {
    expect(() => parseDNSServerJson(text)).toThrow()
  }
})
