import { test, expect } from 'bun:test'
import { example } from './guide'
import { hopLink, observed, pathLabel } from './paths'
import type { Path } from './store'
const path: Path = {
  steps: [
    { kind: 'inbound', tag: 'in', type: 'shadowsocks', port: 1234 },
    { kind: 'outbound', tag: 'group', type: 'selector' },
    { kind: 'endpoint', tag: 'vpn', type: 'wireguard' },
  ],
  rule: 0,
  conditional: true,
}
test('observations require the same ingress and entire outbound chain', () => {
  expect(observed(path, [{ inbound: 'shadowsocks/in', chains: ['group', 'vpn'] }])).toBeTrue()
  expect(observed(path, [{ inbound: 'shadowsocks/in', chains: ['vpn', 'group'] }])).toBeFalse()
  expect(observed(path, [{ inbound: 'shadowsocks/other', chains: ['group', 'vpn'] }])).toBeFalse()
  expect(hopLink(path.steps[2]!)).toEqual({ path: '/dashboard/endpoints', query: { focus: 'vpn' } })
  expect(pathLabel(path)).toContain('wireguard')
})
test('multi-machine examples pair the previous outbound with the next inbound', () => {
  const nodes = example('tunnel')
  expect(nodes.length).toBe(3)
  for (let i = 1; i < nodes.length; i++) expect(nodes[i]!.input).toBe(nodes[i - 1]!.output)
  expect(nodes.at(-1)?.output).toBe('WireGuard')
})
