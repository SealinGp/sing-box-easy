import { expect, test } from 'bun:test'
import { locateField } from './fieldLink'
test('locates the exact indexed rule even when names repeat and strings resemble JSON', () => {
  const text = JSON.stringify(
    { route: { rules: [{ action: 'first', data: '🪴' }, { rules: [{ action: 'second' }] }] } },
    null,
    2,
  )
  expect(locateField(text, 'route.rules[1].rules[0].action')).toEqual({
    offset: text.lastIndexOf('"action"'),
    length: 8,
  })
  const pos = locateField(text, 'route.rules[1]')!
  expect(text.slice(pos.offset, pos.offset + pos.length)).toBe('{')
})
test('ambiguous, missing and invalid paths have no fallback to another key', () => {
  for (const path of ['a', '__proto__', 'b[2]', 'b.0', 'b[-1]', 'b[0]..a', 'b[0];', 'b[0].a.b']) {
    expect(locateField('{"a":0,"a":2,"b":[{"a":1}]}', path)).toBeUndefined()
  }
  expect(locateField('{"b":', 'b')).toBeUndefined()
})
