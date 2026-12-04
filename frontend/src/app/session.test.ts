import { expect, test } from 'bun:test'
import { createSession } from './session'

test('unauthorized clears credentials and redirects once, including during concurrent requests', () => {
  const entries = new Map<string, string>()
  const destinations: string[] = []
  const location = {
    pathname: '/dashboard',
    assign: (path: string | URL) => destinations.push(String(path)),
  }
  const session = createSession(
    () => ({
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => {
        entries.set(key, value)
      },
      removeItem: (key) => {
        entries.delete(key)
      },
    }),
    () => location,
  )
  session.setToken('example')
  expect(entries.get('sb_token')).toBe('example')
  session.onUnauthorized()
  session.onUnauthorized()
  expect(session.getToken()).toBeNull()
  expect(destinations).toEqual(['/login'])
  location.pathname = '/login'
  session.setToken('replacement')
  session.onUnauthorized()
  expect(destinations).toEqual(['/login'])
})
