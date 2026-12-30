/**
 * TLS templates for inbounds, and the checks that keep a half-filled one from
 * reaching the core. Every template is complete, valid JSON: generated values
 * come from the caller, never from placeholder strings that could be saved.
 */
import { isRetired } from '../../schemas/optionSchema'

export type Dict = Record<string, unknown>
export type TLSTemplate = 'reality' | 'selfSigned' | 'acme' | 'files'

/** A site that serves TLS 1.3 and HTTP/2, which the Reality handshake needs. */
export const DEFAULT_REALITY_SITE = 'www.microsoft.com'
export const DEFAULT_CERTIFICATE_NAME = 'example.com'
export const VISION_FLOW = 'xtls-rprx-vision'
const HTTPS_PORT = 443
const DEFAULT_LISTEN = '127.0.0.1'

/** These run over QUIC: TLS is mandatory and Reality is not available. */
const QUIC_TYPES = ['hysteria', 'hysteria2', 'tuic']
const REALITY_TYPES = ['vless', 'trojan', 'anytls']

export const isQuic = (type: unknown) => QUIC_TYPES.includes(String(type))

export function templatesFor(type: unknown): TLSTemplate[] {
  const certificates: TLSTemplate[] = ['selfSigned', 'acme', 'files']
  return REALITY_TYPES.includes(String(type)) ? ['reality', ...certificates] : certificates
}

export function asDict(value: unknown): Dict {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : {}
}

export function firstText(value: unknown): string {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

/** 1.14 moved inline ACME options into a certificate provider. */
export const acmeKey = (version?: string) =>
  isRetired({ removed: '1.14.0' }, version) ? 'certificate_provider' : 'acme'

export function realityTLS(privateKey: string, shortId: string, site = DEFAULT_REALITY_SITE): Dict {
  return {
    enabled: true,
    server_name: site,
    reality: {
      enabled: true,
      handshake: { server: site, server_port: HTTPS_PORT },
      private_key: privateKey,
      short_id: [shortId],
    },
  }
}

const base = (type: unknown): Dict => ({
  enabled: true,
  ...(isQuic(type) ? { alpn: ['h3'] } : {}),
})

export const certificateTLS = (
  type: unknown,
  name: string,
  pem: { certificate: string[]; key: string[] },
): Dict => ({ ...base(type), server_name: name, certificate: pem.certificate, key: pem.key })

export const filesTLS = (type: unknown): Dict => ({
  ...base(type),
  certificate_path: '',
  key_path: '',
})

export const acmeTLS = (type: unknown, version?: string): Dict => ({
  ...base(type),
  server_name: '',
  [acmeKey(version)]: {
    ...(acmeKey(version) === 'certificate_provider' ? { type: 'acme' } : {}),
    domain: [],
    email: '',
  },
})

/**
 * Sibling fields a template fills on an untouched form: a server that listens
 * on loopback without a port or a user is not reachable by any client. Values
 * the operator already chose stay as they are.
 */
export function serverDefaults(
  record: Dict,
  template: TLSTemplate,
  generate: { uuid: () => string; secret: () => string },
): Dict {
  const patch: Dict = {}
  if (!record.listen_port) {
    patch.listen_port = HTTPS_PORT
    if (!record.listen || record.listen === DEFAULT_LISTEN) patch.listen = '::'
  }
  const users = Array.isArray(record.users) ? (record.users as Dict[]) : []
  // Vision needs raw TCP, so it cannot be combined with a transport.
  const vision =
    record.type === 'vless' && template === 'reality' && !asDict(record.transport).type
      ? { flow: VISION_FLOW }
      : {}
  if (users.length) {
    if ('flow' in vision && users.some((user) => !user.flow))
      patch.users = users.map((user) => (user.flow ? user : { ...user, ...vision }))
  } else if (record.type === 'vless') {
    patch.users = [{ uuid: generate.uuid(), ...vision }]
  } else if (record.type === 'tuic') {
    patch.users = [{ uuid: generate.uuid(), password: generate.secret() }]
  } else if (['hysteria2', 'trojan', 'anytls'].includes(String(record.type))) {
    patch.users = [{ password: generate.secret() }]
  }
  return patch
}

/** An i18n key when the core would refuse this TLS block, otherwise null. */
export function inboundTLSIssue(type: unknown, value: unknown): string | null {
  const tls = asDict(value)
  if (tls.enabled !== true) return isQuic(type) ? 'inbounds.validation.tlsRequired' : null
  const reality = asDict(tls.reality)
  if (reality.enabled === true) {
    if (!reality.private_key) return 'inbounds.validation.realityKeyRequired'
    return asDict(reality.handshake).server ? null : 'inbounds.validation.realitySiteRequired'
  }
  const provider = tls.certificate_provider
  if (typeof provider === 'string' && provider) return null
  const acme = asDict(provider ?? tls.acme)
  if (Object.keys(acme).length) {
    // Providers other than ACME have fields of their own.
    if (acme.type && acme.type !== 'acme') return null
    return firstText(acme.domain) ? null : 'inbounds.validation.acmeDomainRequired'
  }
  const has = (key: string) => !!firstText(tls[key])
  const complete =
    (has('certificate') || has('certificate_path')) && (has('key') || has('key_path'))
  return complete ? null : 'inbounds.validation.certificateRequired'
}
