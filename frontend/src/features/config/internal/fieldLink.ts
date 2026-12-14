import { parseTree, type ParseError } from 'jsonc-parser'

// Only accept the scanner's structural paths, never arbitrary expressions.
export function locateField(text: string, path: string) {
  if (path.length > 512 || !/^[a-z_]\w*(?:\[\d{1,8}\]|\.[a-z_]\w*)*$/.test(path)) return
  const errors: ParseError[] = []
  let node = parseTree(text, errors, { disallowComments: true })
  if (errors.length || !node) return
  for (const [segment] of path.matchAll(/[a-z_]\w*|\[\d+\]/g)) {
    if (!node) return
    if (segment.startsWith('[')) {
      if (node.type !== 'array') return
      node = node.children?.[Number(segment.slice(1, -1))]
    } else {
      if (node.type !== 'object') return
      const entries = node.children?.filter((item) => item.children?.[0]?.value === segment)
      if (entries?.length !== 1) return
      node = entries[0]?.children?.[1]
    }
  }
  if (!node) return
  const focus = node.parent?.type === 'property' ? node.parent.children?.[0] : node
  if (!focus) return
  return { offset: focus.offset, length: focus === node ? 1 : focus.length }
}
