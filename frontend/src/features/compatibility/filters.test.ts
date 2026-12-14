import { expect, test } from 'bun:test'
import { findingGroups } from './filters'
import type { CompatibilityRule } from '../../shared/config/coreInfo'

test('keep installed blockers visible when comparing with a different target', () => {
  const base: CompatibilityRule = {
    id: '',
    installed: 'clear',
    running: 'unknown',
    docs: '',
    fixture: '',
  }
  const rules: CompatibilityRule[] = [
    { ...base, id: 'a', installed: 'blocker' },
    { ...base, id: 'b', targets: { next: 'blocker' }, guided: true },
    { ...base, id: 'c', running: 'blocker' },
    { ...base, id: 'download_detour' },
  ]
  const groups = findingGroups(rules, 'next', false, true)
  expect(groups.all).toEqual(rules)
  expect(groups.blockers.map((r) => r.id)).toEqual(['a', 'b'])
  expect(groups.guided.map((r) => r.id)).toEqual(['b', 'download_detour'])
  expect(findingGroups(rules, 'stable', true, false).blockers.map((r) => r.id)).toEqual(['a', 'c'])
})
