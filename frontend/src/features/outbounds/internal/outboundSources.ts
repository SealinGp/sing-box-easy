export function sourceFor(
  tag: string,
  managed: ReadonlySet<string>,
  subscriptionId: (tag: string) => string,
) {
  if (managed.has(tag)) return 'rules'
  const id = subscriptionId(tag)
  return id ? 'subscription:' + id : 'local'
}
export function sourceMatches(source: string, filter: string) {
  return (
    !filter ||
    source === filter ||
    (filter === 'subscriptions' && source.startsWith('subscription:'))
  )
}
