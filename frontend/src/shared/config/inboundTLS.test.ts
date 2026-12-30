import { describe, expect, test } from 'bun:test'
import {
  acmeTLS,
  certificateTLS,
  filesTLS,
  inboundTLSIssue,
  realityTLS,
  serverDefaults,
  templatesFor,
} from './inboundTLS'

const generate = { uuid: () => 'uuid', secret: () => 'secret' }

describe('templates', () => {
  test('Reality is offered for TCP protocols only', () => {
    expect(templatesFor('vless')[0]).toBe('reality')
    expect(templatesFor('hysteria2')).toEqual(['selfSigned', 'acme', 'files'])
  })
  test('Reality uses one site for the SNI and the handshake', () => {
    const tls = realityTLS('key', 'abcd', 'www.example.com')
    expect(tls).toMatchObject({
      server_name: 'www.example.com',
      reality: { handshake: { server: 'www.example.com', server_port: 443 }, short_id: ['abcd'] },
    })
    expect(inboundTLSIssue('vless', tls)).toBeNull()
  })
  test('QUIC certificates announce h3, TCP ones do not', () => {
    const pem = { certificate: ['c'], key: ['k'] }
    expect(certificateTLS('hysteria2', 'example.com', pem).alpn).toEqual(['h3'])
    expect(certificateTLS('trojan', 'example.com', pem)).not.toHaveProperty('alpn')
    expect(inboundTLSIssue('hysteria2', certificateTLS('hysteria2', 'x', pem))).toBeNull()
  })
  test('ACME follows the installed core', () => {
    expect(acmeTLS('hysteria2', '1.14.4')).toHaveProperty('certificate_provider.type', 'acme')
    expect(acmeTLS('hysteria2', '1.13.0')).toHaveProperty('acme')
    expect(acmeTLS('hysteria2', '1.13.0')).not.toHaveProperty('certificate_provider')
  })
})

describe('serverDefaults', () => {
  test('makes an untouched form reachable', () => {
    expect(serverDefaults({ type: 'vless', listen: '127.0.0.1' }, 'reality', generate)).toEqual({
      listen: '::',
      listen_port: 443,
      users: [{ uuid: 'uuid', flow: 'xtls-rprx-vision' }],
    })
    expect(serverDefaults({ type: 'hysteria2' }, 'selfSigned', generate).users).toEqual([
      { password: 'secret' },
    ])
  })
  test('keeps what the operator chose', () => {
    const record = {
      type: 'vless',
      listen: '127.0.0.1',
      listen_port: 8443,
      users: [{ uuid: 'mine', flow: '' }],
    }
    expect(serverDefaults(record, 'reality', generate)).toEqual({
      users: [{ uuid: 'mine', flow: 'xtls-rprx-vision' }],
    })
    expect(serverDefaults(record, 'files', generate)).toEqual({})
    expect(serverDefaults({ ...record, transport: { type: 'ws' } }, 'reality', generate)).toEqual(
      {},
    )
  })
})

describe('inboundTLSIssue', () => {
  test('names what is missing', () => {
    expect(inboundTLSIssue('hysteria2', undefined)).toBe('inbounds.validation.tlsRequired')
    expect(inboundTLSIssue('vless', undefined)).toBeNull()
    expect(inboundTLSIssue('vless', realityTLS('', 'a'))).toBe(
      'inbounds.validation.realityKeyRequired',
    )
    expect(inboundTLSIssue('hysteria2', filesTLS('hysteria2'))).toBe(
      'inbounds.validation.certificateRequired',
    )
    expect(inboundTLSIssue('hysteria2', acmeTLS('hysteria2', '1.14.0'))).toBe(
      'inbounds.validation.acmeDomainRequired',
    )
  })
  test('accepts scalar PEM values and shared or non-ACME providers', () => {
    expect(inboundTLSIssue('trojan', { enabled: true, certificate: 'c', key_path: 'k' })).toBeNull()
    expect(inboundTLSIssue('trojan', { enabled: true, certificate_provider: 'main' })).toBeNull()
    expect(
      inboundTLSIssue('trojan', { enabled: true, certificate_provider: { type: 'tailscale' } }),
    ).toBeNull()
  })
})
