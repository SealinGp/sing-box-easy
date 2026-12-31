import { DNS_SERVER_TYPE_NAMES } from '../../../schemas/dnsServerFields'

export function parseDNSServerJson(text: string): Record<string, unknown> {
  const server = JSON.parse(text)
  if (!server || typeof server !== 'object' || Array.isArray(server)) {
    throw new Error('dns.servers.json.objectRequired')
  }
  if (!DNS_SERVER_TYPE_NAMES.includes(server.type)) {
    throw new Error('dns.servers.json.typeRequired')
  }
  return server
}
