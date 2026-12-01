import { expect, test } from 'bun:test'
import { effectScope, reactive, ref } from 'vue'
import type { RuntimeGroup } from '../types/runtime'
import type { MemberSort } from '../utils/proxyGroups'
import { useQualitySwitchMotion } from './useQualitySwitchMotion'

test('successive quality switches preserve the order of the remaining visible cards', () => {
  const members = ['A', 'B', 'C', 'D'].map((name) => ({
    name,
    type: 'direct',
    delay: 10,
    group: false,
  }))
  const group: RuntimeGroup = {
    name: 'Quality',
    type: 'Selector',
    delay: 10,
    switchable: true,
    now: 'B',
    auto_selection: { enabled: true, interval_seconds: 300, reason: 'retained' },
    members,
  }
  const props = reactive({ group, members, open: true, memberSort: 'default' as MemberSort })
  const scope = effectScope()
  try {
    const ordered = scope.run(() => useQualitySwitchMotion(ref(), props))!
    const names = () => ordered.value.map((m) => m.name).join('')
    expect(names()).toBe('BACD')
    props.group.now = 'D'
    expect(names()).toBe('DBAC')
    props.group.now = 'C'
    expect(names()).toBe('CDBA')
    props.members = [members[0]!, members[1]!]
    expect(names()).toBe('BA')
    props.memberSort = 'name'
    expect(names()).toBe('AB')
  } finally {
    scope.stop()
  }
})
