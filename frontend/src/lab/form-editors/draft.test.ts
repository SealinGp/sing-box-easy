import { describe, expect, test } from 'bun:test'
import { differences, output, summary, validate, visibleFields } from './draft'
import { modules, samples } from './samples'

function example(id: string) {
  return samples.find((s) => s.id === id)!
}

describe('isolated form editor examples', () => {
  test('every module has distinct selectable objects and a valid default draft', () => {
    expect(new Set(samples.map((s) => s.id)).size).toBe(samples.length)
    for (const module of Object.keys(modules)) {
      expect(samples.filter((s) => s.module === module).length).toBeGreaterThan(1)
    }
    for (const s of samples) {
      expect(validate(s, s.initial).size).toBe(0)
      expect(differences(s, s.initial, { ...s.initial })).toEqual([])
      expect(JSON.parse(output(s, s.initial))).toBeObject()
      expect(summary(s, s.initial).length).toBeGreaterThan(0)
    }
  })

  test('switching off security excludes nested children without clearing values', () => {
    const sample = example('hk1')
    const draft = {
      ...sample.initial,
      'tls.enabled': false,
      'tls.alpn': ',',
      'tls.utls.fingerprint': 'firefox',
    }
    expect(visibleFields(sample, draft).has('tls.utls.fingerprint')).toBe(false)
    expect(JSON.parse(output(sample, draft)).tls).toEqual({ enabled: false })
    const enabled = { ...draft, 'tls.enabled': true }
    expect(validate(sample, enabled).has('tls.alpn')).toBe(true)
    expect(output(sample, enabled)).toBe('')
    const fixed = { ...enabled, 'tls.alpn': 'h2， http/1.1' }
    const tls = JSON.parse(output(sample, fixed)).tls
    expect(tls.utls.fingerprint).toBe('firefox')
    expect(tls.alpn).toEqual(['h2', 'http/1.1'])
    expect(differences(sample, sample.initial, fixed).map((d) => d.field.key)).toEqual([
      'tls.utls.fingerprint',
    ])
  })

  test('only visible subscription fields block the preview', () => {
    const sample = example('sub0')
    const draft = { ...sample.initial, update_interval: '12' }
    expect(validate(sample, draft).has('update_interval')).toBeTrue()
    const disabled = { ...draft, auto_update: false }
    expect(validate(sample, disabled).size).toBe(0)
    expect(JSON.parse(output(sample, disabled))).not.toHaveProperty('update_interval')
    expect(validate(sample, { ...disabled, fetch_mode: 'proxy' }).has('proxy_url')).toBeTrue()
  })

  test('rule actions retain the previous target in memory without publishing it', () => {
    for (const id of ['route0', 'dns0']) {
      const sample = example(id)
      const next = { ...sample.initial, action: 'reject' }
      const result = JSON.parse(output(sample, next))
      expect(result.method).toBe('default')
      expect(result).not.toHaveProperty('server')
      expect(result).not.toHaveProperty('outbound')
      expect(result).not.toHaveProperty('disable_cache')
      expect(output(sample, { ...next, action: 'route' })).toBe(output(sample, sample.initial))
    }
  })

  test('the preview masks credentials and describes a password change without exposing it', () => {
    for (const [id, key] of [
      ['hk1', 'uuid'],
      ['jp1', 'password'],
      ['in0', 'users.0.password'],
    ] as const) {
      const s = example(id)
      const draft = {
        ...s.initial,
        [key]: key === 'uuid' ? '1755627e-eea0-46b5-8516-e1afa71ce032' : 'preview-value',
      }
      const preview = output(s, draft)
      expect(preview).toContain('••••••')
      expect(preview).not.toContain(String(draft[key]))
      const [change] = differences(s, s.initial, draft)
      expect(change?.from).toEqual('••••••')
      expect(change?.to).toEqual('••••••')
    }
  })

  test('port boundaries and text resembling a placeholder', () => {
    const s = example('hk1')
    for (const port of ['0', '-1', '65536', '1.5', '2e2', '']) {
      expect(validate(s, { ...s.initial, server_port: port }).has('server_port')).toBeTrue()
    }
    for (const port of ['1', '65535']) {
      const result = JSON.parse(output(s, { ...s.initial, server: '默认', server_port: port }))
      expect(result.server_port).toBe(Number(port))
      expect(result.server).toBe('默认')
    }
  })
})
