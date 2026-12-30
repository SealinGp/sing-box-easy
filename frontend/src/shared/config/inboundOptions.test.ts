import { expect, test } from 'bun:test'
import { inboundOptions } from './inboundOptions'

const inbounds = [
  { tag: 'lan', type: 'mixed' },
  { tag: 'tun-in', type: 'tun' },
  { tag: '', type: 'http' },
] as Parameters<typeof inboundOptions>[0]
const endpointLabel = (tag: string, type: string) => `${tag} (${type})`

test('a rule can match every tagged inbound and endpoint', () => {
  const options = inboundOptions(inbounds, {
    injectableOnly: false,
    endpoints: [{ tag: 'wg', type: 'wireguard' }],
    endpointLabel,
  })
  expect(options).toEqual([
    { value: 'lan', label: 'lan · mixed' },
    { value: 'tun-in', label: 'tun-in · tun' },
    { value: 'wg', label: 'wg (wireguard)' },
  ])
})

test('a detour offers only other injectable inbounds', () => {
  const choose = (exclude?: string) =>
    inboundOptions(inbounds, { injectableOnly: true, exclude, endpoints: [], endpointLabel })
  expect(choose().map((option) => option.value)).toEqual(['lan'])
  expect(choose('lan')).toEqual([])
})
