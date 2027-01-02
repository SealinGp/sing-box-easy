import { expect, test } from 'bun:test'
import { createNodeFlowPreference } from './nodeFlowPreference'

test('the node flow defaults to a single line only on phones until explicitly toggled', () => {
  const saved = new Map<string, string>()
  const storage = () => ({
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  })
  const choice = createNodeFlowPreference(storage)
  expect(choice.isCollapsed(true)).toBeTrue()
  expect(choice.isCollapsed(false)).toBeFalse()
  expect(saved.size).toBe(0)
  choice.setCollapsed(false)
  expect(choice.isCollapsed(true)).toBeFalse()
  expect(createNodeFlowPreference(storage).isCollapsed(true)).toBeFalse()
  saved.set('sbe-node-flow-collapsed', '1')
  expect(createNodeFlowPreference(storage).isCollapsed(false)).toBeTrue()
})

test('blocked storage keeps the user choice across workspaces', () => {
  const choice = createNodeFlowPreference(() => {
    throw new Error('blocked')
  })
  choice.setCollapsed(true)
  expect(choice.isCollapsed(false)).toBeTrue()
  choice.setCollapsed(false)
  expect(choice.isCollapsed(true)).toBeFalse()
})
