import type { Group } from '../noderules'

// Walk incoming edges once. Every ancestor would close a cycle.
export function blockedGroups(
  groups: Pick<Group, 'name' | 'extra_tags'>[],
  current: string,
  draft: string,
) {
  const parents = new Map<string, string[]>()
  for (const group of groups) {
    for (const tag of group.extra_tags ?? []) {
      const list = parents.get(tag) ?? []
      list.push(group.name)
      parents.set(tag, list)
    }
  }
  const blocked = new Set([current, draft.trim()])
  for (const name of blocked) {
    for (const parent of parents.get(name) ?? []) blocked.add(parent)
  }
  return blocked
}
