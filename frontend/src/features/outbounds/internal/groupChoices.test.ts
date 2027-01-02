import { expect, test } from 'bun:test'
import { blockedGroups } from './groupChoices'
test('blocks the current group and all ancestors across renames, keeping siblings selectable', () => {
  const groups = [
    { name: 'A', extra_tags: ['B', 'D'] },
    { name: 'B', extra_tags: ['C'] },
    { name: 'C', extra_tags: ['direct'] },
  ]
  expect([...blockedGroups(groups, 'C', ' New ')].sort()).toEqual(['A', 'B', 'C', 'New'])
})
