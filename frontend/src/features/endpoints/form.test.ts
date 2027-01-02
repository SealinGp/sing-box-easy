import { test, expect } from 'bun:test'
import { parseList, readJson, supported, problem, payload } from './form'
test('dynamic peer and unknown fields survive form edits', () => {
  const entry = readJson(
    '{"type":"wireguard","tag":"wg","private_key":"test","address":"10.0.0.1/24","peers":[{"public_key":"p","future":true}]}',
  )
  expect(problem(entry)).toBe('')
  expect(JSON.parse(JSON.stringify(payload(entry).peers))).toEqual([
    { public_key: 'p', future: true },
  ])
  entry.peers![0]!.port = 1234
  expect(problem(entry)).toBe('needPeer')
  expect(parseList(' a, b，c ')).toEqual(['a', 'b', 'c'])
  expect(() => readJson('[]')).toThrow()
})
test('version gates and disabled dependent fields', () => {
  expect(supported('wireguard', '1.10.0')).toBeFalse()
  expect(supported('wireguard', '1.11.1')).toBeTrue()
  expect(supported('tailscale', '1.11.1')).toBeFalse()
  expect(supported('tailscale', '1.12.0')).toBeTrue()
  const e = { type: 'tailscale', tag: 'test', exit_node_allow_lan_access: true }
  expect(payload(e).exit_node_allow_lan_access).toBeUndefined()
  expect(e.exit_node_allow_lan_access).toBeTrue()
})
