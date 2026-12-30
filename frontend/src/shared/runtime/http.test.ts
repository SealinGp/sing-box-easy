import { expect, test } from 'bun:test'
import { ApiService } from './http'
import { Code, ApiError } from './envelope'

test('HTTP and business errors preserve identity, authorization and config notifications', async () => {
  const received: string[] = []
  const problems: unknown[] = []
  let unauthorized = 0
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      received.push(request.headers.get('authorization') || '')
      const path = new URL(request.url).pathname
      if (path === '/401') return new Response('Unauthorized', { status: 401 })
      const code = path === '/config' ? Code.ConfigError : Code.Unauthorized
      return Response.json(
        { code, msg: path, data: ['issue'] },
        { status: path === '/config' ? 400 : 200 },
      )
    },
  })
  try {
    const client = new ApiService(() => ({
      getToken: () => 'example',
      onUnauthorized: () => {
        unauthorized++
      },
      onConfigProblem: (data, msg) => problems.push({ data, msg }),
    }))
    for (const path of ['/auth', '/401', '/config']) {
      const err = await client.get(new URL(path, server.url).href).catch((e) => e)
      expect(err).toBeInstanceOf(path === '/401' ? Error : ApiError)
    }
    expect(received).toEqual(Array(3).fill('Bearer example'))
    expect(unauthorized).toBe(2)
    expect(problems).toEqual([{ data: ['issue'], msg: '/config' }])
  } finally {
    await server.stop(true)
  }
})

test('a config problem can replace the raw message with a localized summary', async () => {
  const server = Bun.serve({
    port: 0,
    fetch: () => Response.json({ code: Code.ConfigError, msg: 'raw', data: {} }),
  })
  try {
    const request = (summary?: string) =>
      new ApiService(() => ({
        getToken: () => null,
        onUnauthorized: () => {},
        onConfigProblem: () => summary,
      }))
        .get(new URL('/', server.url).href)
        .catch((error) => error.message)
    expect(await request('explained')).toBe('explained')
    expect(await request()).toBe('raw')
  } finally {
    await server.stop(true)
  }
})
