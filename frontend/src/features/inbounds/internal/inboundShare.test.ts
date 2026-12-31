import { expect, test } from 'bun:test'
import { shareDraft } from './inboundShare'
import type { Inbound } from '../../../shared/config/inbound'

test('sharing selects eligible inbounds within the chosen list scope', () => {
  const node = { tag: 'relay', type: 'vmess', listen_port: 41142 } as Inbound
  expect(shareDraft(node, [], 'relay.test').selected).toBe(true)
  expect(shareDraft(node, ['different'], 'relay.test').selected).toBe(false)
  expect(shareDraft(node, ['relay'], 'relay.test').port).toBe(41142)
  expect(shareDraft({ tag: 'tun', type: 'tun' } as Inbound, [], 'relay.test').selected).toBe(false)
})
