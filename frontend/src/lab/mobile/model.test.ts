import { describe, expect, test } from 'bun:test'
import {
  applyDraft,
  entry,
  groups,
  nodes,
  parseOutbound,
  records,
  subscriptionNodes,
  technical,
  validate,
} from './model'

describe('mobile lab fixtures', () => {
  test('auto-update only validates and displays an active interval', () => {
    const row = records().find((r) => r.kind === 'subscriptions')!
    row.interval = 'bad'
    expect(validate(row, [])).toBe('interval')
    row.automatic = false
    expect(validate(row, [])).toBe('')
    expect(JSON.stringify(technical(row))).not.toContain('interval')
    expect(row.interval).toBe('bad')
  })
  test('port bounds, duplicate names and preview fields', () => {
    const row = entry('inbounds', 101, 'mixed-in')
    expect(validate(row, records())).toBe('duplicate')
    row.name = 'Local'
    row.port = 65536
    expect(validate(row, records())).toBe('port')
    row.port = 65535
    expect(technical(row)).toMatchObject({ listen_port: 65535, tag: 'Local' })
    expect(technical(entry('outbounds', 102, 'New'))).toMatchObject({ server_port: 443 })
  })
  test('subscription URL and group references', () => {
    expect(validate(entry('subscriptions', 101, 'Sample'), [])).toBe('address')
    for (const group of groups)
      for (const id of group.options) expect(nodes.some((n) => n.id === id)).toBe(true)
  })
  test('provider counts resolve to the same records shown with managed outbounds', () => {
    const items = records()
    const providers = items.filter((r) => r.kind === 'subscriptions')
    const managed = providers.flatMap((provider) => subscriptionNodes(items, provider.id))
    expect(managed.map((r) => r.nodeId).sort()).toEqual(nodes.map((node) => node.id).sort())
    expect(managed.every((r) => r.managed && typeof r.subscriptionId === 'number')).toBe(true)
    expect(technical(managed[0]!)).toMatchObject({ type: 'vless' })
  })
  test('saving a subscription uses the preview values and preserves its update result', () => {
    const row = records().find((r) => r.kind === 'subscriptions')!
    const draft = {
      ...row,
      name: ' Saved ',
      address: ' https://example.com/saved ',
      automatic: false,
    }
    row.updated = true
    row.failed = true
    applyDraft(row, draft)
    expect(technical(row)).toEqual(technical(draft))
    expect(row).toMatchObject({ updated: true, failed: true, interval: '24h' })
  })
  test('outbound import preserves supported fields and rejects unsupported options', () => {
    expect(
      parseOutbound('{"type":"socks","tag":"Edge","server":"edge.example.com","server_port":1080}'),
    ).toEqual({ name: 'Edge', address: 'edge.example.com', type: 'socks', port: 1080 })
    expect(parseOutbound('null')).toBeNull()
    expect(
      parseOutbound(
        '{"type":"http","tag":"Test","server":"test.example","server_port":80,"tls":{}}',
      ),
    ).toBeNull()
  })
})
