import { expect, test } from 'bun:test'
import { isSubscriptionTag, tagIssue } from './tagEdit'

test('an unchanged tag is always accepted', () => {
  expect(tagIssue('a', 'a', ['a'])).toBe('')
  expect(tagIssue('n 0011 | sub', 'n 0011 | sub', [])).toBe('')
})
test('a new tag must be unique and well formed', () => {
  expect(tagIssue('b', 'a', ['a'])).toBe('')
  expect(tagIssue('b', 'a', ['a', 'b'])).toBe('editor.tagEdit.taken')
  expect(tagIssue(' ', 'a', [])).toBe('editor.tagEdit.required')
  expect(tagIssue('b ', 'a', [])).toBe('editor.tagEdit.spaces')
  expect(tagIssue('b/c', 'a', [])).toBe('editor.tagEdit.slash')
  expect(tagIssue('b | c', 'a', [])).toBe('editor.tagEdit.reserved')
})
test('subscription nodes are recognized', () => {
  expect(isSubscriptionTag('n 0011 | sub')).toBe(true)
  expect(isSubscriptionTag('n|sub')).toBe(false)
})
