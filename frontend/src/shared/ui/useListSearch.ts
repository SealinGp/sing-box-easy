import { computed, ref } from 'vue'

/** Keep the source position for actions that address configuration entries by index. */
export function useListSearch<T>(
  items: () => readonly T[],
  fields: (item: T, index: number) => unknown[],
) {
  const query = ref('')
  const results = computed(() => {
    const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return items().flatMap((item, index) => {
      if (terms.length) {
        const text = fields(item, index)
          .map((value) => (typeof value === 'object' ? JSON.stringify(value) : String(value ?? '')))
          .join(' ')
          .toLowerCase()
        if (!terms.every((term) => text.includes(term))) return []
      }
      return [{ item, index }]
    })
  })
  return { query, results }
}
