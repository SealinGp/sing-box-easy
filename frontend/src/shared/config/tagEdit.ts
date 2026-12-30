/** Checks for changing the tag of an existing entity. Returns an i18n key. */
export function tagIssue(tag: unknown, original: string, taken: readonly string[]): string {
  if (tag === original) return ''
  if (typeof tag !== 'string' || !tag.trim()) return 'editor.tagEdit.required'
  if (tag.trim() !== tag) return 'editor.tagEdit.spaces'
  if (tag.includes(' | ')) return 'editor.tagEdit.reserved'
  // Tags are path segments in the editing API.
  if (tag.includes('/')) return 'editor.tagEdit.slash'
  return taken.includes(tag) ? 'editor.tagEdit.taken' : ''
}

/** The updater owns these: `<name> <fingerprint> | <subscription id>`. */
export const isSubscriptionTag = (tag: string) => tag.includes(' | ')
