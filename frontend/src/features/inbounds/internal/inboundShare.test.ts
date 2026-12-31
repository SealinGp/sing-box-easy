import { expect, test } from 'bun:test'
import { shareDraft, shareableSelection } from './inboundShare'
import type { Inbound } from '../../../shared/config/inbound'

test('sharing selects eligible inbounds within the chosen list scope', () => {
  const node = { tag: 'relay', type: 'vmess', listen_port: 41142 } as Inbound
  expect(shareDraft(node, [], 'relay.test').selected).toBe(true)
  expect(shareDraft(node, ['different'], 'relay.test').selected).toBe(false)
  expect(shareDraft(node, ['relay'], 'relay.test').port).toBe(41142)
  expect(shareDraft({ tag: 'tun', type: 'tun' } as Inbound, [], 'relay.test').selected).toBe(false)
})

test('bulk share preserves checked rows and exports only selected convertible inbounds', () => {
  const nodes = [
    { tag: 'tun-in', type: 'tun' },
    { tag: 'dns-in', type: 'direct', listen_port: 53 },
    { tag: 'relay', type: 'vmess', listen_port: 41142 },
    { tag: 'other', type: 'http', listen_port: 8080 },
  ] as Inbound[]
  for (const selection of [
    ['tun-in', 'dns-in'],
    ['tun-in', 'relay'],
  ]) {
    const rows = nodes.map((node) => shareDraft(node, selection, 'relay.test'))
    expect(rows.filter((row) => row.selected).map((row) => row.tag)).toEqual(selection)
    expect(shareableSelection(rows).map((row) => row.tag)).toEqual(
      selection.filter((tag) => tag === 'relay'),
    )
  }
})
