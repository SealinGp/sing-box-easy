import { shallowRef, watch, type Ref } from 'vue'

// Rule indices are API addresses, not identities. Confirm a successful edit,
// deletion or permutation against the reloaded rules before reusing draft keys.
export function useRuleDraftKeys(rules: Readonly<Ref<readonly object[]>>) {
  const keys = shallowRef<string[]>([])
  let nextKey = 0
  let expected: (number | undefined)[] | undefined
  const fresh = () => String(++nextKey)

  watch(
    rules,
    (next, previous = []) => {
      const before = previous.map((rule) => JSON.stringify(rule))
      const after = next.map((rule) => JSON.stringify(rule))
      const order = expected
      expected = undefined
      if (
        order?.length === after.length &&
        order.every((old, i) => old === undefined || before[old] === after[i])
      ) {
        keys.value = order.map((old) => (old === undefined ? fresh() : keys.value[old]!))
        return
      }

      // Unexpected external changes have no permutation. Reuse occurrences
      // only when their number is unchanged, so a deleted duplicate's draft
      // cannot silently move to a surviving sibling.
      const matches = new Map<string, string[]>()
      before.forEach((body, i) => {
        const group = matches.get(body)
        if (group) group.push(keys.value[i]!)
        else matches.set(body, [keys.value[i]!])
      })
      const counts = new Map<string, number>()
      for (const body of after) counts.set(body, (counts.get(body) ?? 0) + 1)
      for (const [body, group] of matches) {
        if (group.length !== counts.get(body)) matches.delete(body)
        else group.reverse()
      }
      keys.value = after.map((body) => matches.get(body)?.pop() ?? fresh())
    },
    { immediate: true, flush: 'sync' },
  )

  function reordered(order: number[]) {
    expected = order
  }
  function removed(index: number) {
    expected = Array.from(rules.value.keys()).filter((i) => i !== index)
  }
  function written(index = rules.value.length, count = 1) {
    expected = Array.from(rules.value.keys())
    for (let i = 0; i < count; i++) expected[index + i] = undefined
  }
  return { keys, reordered, removed, written }
}
