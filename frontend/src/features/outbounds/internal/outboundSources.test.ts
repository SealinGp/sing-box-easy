import { expect, test } from 'bun:test'
import { sourceFor, sourceMatches } from './outboundSources'
test('classifies managed, subscription and local tags without prefix matches', () => {
  const managed = new Set(['Google'])
  expect(sourceFor('Google', managed, () => 'sub_1')).toBe('rules')
  expect(sourceFor('direct', managed, () => '')).toBe('local')
  const feed = sourceFor('node', managed, () => 'sub_10')
  expect(sourceMatches(feed, 'subscriptions')).toBeTrue()
  expect(sourceMatches(feed, 'subscription:sub_1')).toBeFalse()
  expect(sourceMatches(feed, 'subscription:sub_10')).toBeTrue()
  expect(sourceMatches('local', 'subscriptions')).toBeFalse()
})
