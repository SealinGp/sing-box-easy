import { afterEach, beforeEach, expect, mock, test } from 'bun:test'
import { consumeUpdateReload, reloadUpdatedPage } from './updateReload'

const page = { href: '', reload: mock(() => {}) }
const values = new Map<string, string>()
const storage = {
  setItem: (key: string, value: string) => values.set(key, value),
  getItem: (key: string) => values.get(key) ?? null,
  removeItem: (key: string) => values.delete(key),
}
const keys = ['location', 'sessionStorage'] as const
const originals = Object.getOwnPropertyDescriptors(globalThis)

beforeEach(() => {
  values.clear()
  page.reload.mockClear()
  page.href = 'http://localhost/dashboard/settings?tab=about#update'
  Object.defineProperty(globalThis, 'location', { configurable: true, value: page })
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage })
})

afterEach(() => {
  for (const key of keys) {
    if (originals[key]) Object.defineProperty(globalThis, key, originals[key])
    else Reflect.deleteProperty(globalThis, key)
  }
})

test('reveals the updated page exactly once after reloading', () => {
  expect(consumeUpdateReload()).toBeNull()
  reloadUpdatedPage({ x: 0.25, y: 0.81 })
  expect(page.reload).toHaveBeenCalledTimes(1)
  expect(consumeUpdateReload()).toEqual({ x: 0.25, y: 0.81 })
  expect(consumeUpdateReload()).toBeNull()
})

test('discards the reveal when returning to a different page', () => {
  reloadUpdatedPage({ x: 0.25, y: 0.81 })
  page.href += '-other'
  expect(consumeUpdateReload()).toBeNull()
  expect(values.size).toBe(0)
})

test('still reloads when session storage is unavailable', () => {
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    get() {
      throw new Error('Storage disabled')
    },
  })
  reloadUpdatedPage({ x: 0.25, y: 0.81 })
  expect(page.reload).toHaveBeenCalledTimes(1)
  expect(consumeUpdateReload()).toBeNull()
})

test('older bundles without an origin return through the viewport center', () => {
  values.set('sbe-update-reload', page.href)
  expect(consumeUpdateReload()).toEqual({ x: 0.5, y: 0.5 })
})

test('invalid coordinates fall back to the viewport center', () => {
  values.set('sbe-update-reload', JSON.stringify({ url: page.href, origin: { x: 3, y: null } }))
  expect(consumeUpdateReload()).toEqual({ x: 0.5, y: 0.5 })
})
