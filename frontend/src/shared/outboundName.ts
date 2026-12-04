/**
 * A subscription node is tagged `<name> <8-hex fingerprint> | <subscription id>`
 * (see "Subscription outbound tags" in CLAUDE.md). Only the first part is for
 * people. The pattern is anchored and strict on purpose: a hand-named outbound
 * that merely contains a "|" must be shown whole.
 */
const NODE_TAG_SUFFIX = / [0-9a-f]{8} \| \S+$/

export function displayName(tag: string): string {
  const name = tag.replace(NODE_TAG_SUFFIX, '')
  return name.trim() === '' ? tag : name
}
