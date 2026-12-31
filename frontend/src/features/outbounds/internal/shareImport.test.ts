import { afterEach, expect, mock, test } from 'bun:test'
import { clearPending, isShareInput, newClaimId, readPending, savePending } from './shareImport'

afterEach(() => mock.restore())

test('share retries recover only metadata and the same claim identifier', () => {
  const memory = new Map<string, string>()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => memory.get(k),
      setItem: (k: string, v: string) => memory.set(k, v),
      removeItem: (k: string) => memory.delete(k),
    },
  })
  try {
    const link = 'http://relay.test/dashboard/inbounds#node-share=id.decryption-key'
    expect(isShareInput(link)).toBe(true)
    expect(isShareInput('{"type":"vmess"}')).toBe(false)
    const id = newClaimId()
    const rows = [{ tag: 'one', type: 'vmess', server: 'relay.test', server_port: 4443 }]
    savePending(link, id, rows)
    expect([...memory.values()].join()).not.toContain('decryption-key')
    expect(readPending(link)?.id).toBe(id)
    expect(readPending(link)?.rows).toEqual(rows)
    expect(readPending(link.replace('id.', 'other.'))).toBeUndefined()
    clearPending(link)
    expect(readPending(link)).toBeUndefined()
  } finally {
    if (old) Object.defineProperty(globalThis, 'sessionStorage', old)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
})
