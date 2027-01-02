import { describe, expect, test } from 'bun:test'
import { createMenu, isMenuActive, searchMenu } from './menu'

describe('navigation discovery', () => {
  test('user management remains discoverable independently of login mode', () => {
    expect(
      searchMenu(
        createMenu((key) => key),
        'users',
      )[0]?.path,
    ).toBe('/dashboard/users')
  })
  test('a subscription deep link does not also select the node list', () => {
    expect(isMenuActive('/dashboard/outbounds/list', '/dashboard/outbounds/subscriptions')).toBe(
      false,
    )
    expect(isMenuActive('/dashboard/dns', '/dashboard/dns/diagnostics')).toBe(true)
    expect(isMenuActive('/dashboard/route', '/dashboard/route-other')).toBe(false)
  })
  test('search supports aliases and multiple terms across group and page', () => {
    const groups = createMenu((key) => key)
    expect(searchMenu(groups, 'connections feeds')[0]?.path).toBe(
      '/dashboard/outbounds/subscriptions',
    )
    expect(searchMenu(groups, '  订阅  ')[0]?.path).toBe('/dashboard/outbounds/subscriptions')
    expect(searchMenu(groups, 'no-such-page')).toHaveLength(0)
  })
})

test('Compatibility is discoverable and distinct from the editor with an issue count', () => {
  const groups = createMenu((key) => key, 2)
  const path = searchMenu(groups, 'migration')[0]?.path
  expect(path).toBe('/dashboard/config/compatibility')
  expect(isMenuActive('/dashboard/config', path!)).toBe(false)
  expect(searchMenu(groups, 'configuration')[0]?.name).toBe('nav.config (2)')
})

test('node workspace keeps four independent routes and legacy search names', () => {
  const menu = createMenu((key) => key)
  expect(menu.find((g) => g.id === 'nodes')?.items.map((item) => item.path)).toEqual([
    '/dashboard/proxies',
    '/dashboard/outbounds/list',
    '/dashboard/outbounds/node-rules',
    '/dashboard/outbounds/subscriptions',
  ])
  expect(searchMenu(menu, '节点规则')[0]?.path).toBe('/dashboard/outbounds/node-rules')
  expect(searchMenu(menu, '代理')[0]?.path).toBe('/dashboard/proxies')
})
