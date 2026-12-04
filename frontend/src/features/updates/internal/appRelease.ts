/** Release tags may include a v prefix; prerelease labels remain significant. */
export function isDifferentRelease(current: string, target: string): boolean {
  const normalize = (version: string) => version.trim().replace(/^v/i, '')
  const candidate = normalize(target)
  return candidate !== '' && candidate !== normalize(current)
}

/** The updater distinguishes anonymous quota exhaustion from account limits and transport errors. */
export function needsGitHubSignIn(message?: string): boolean {
  return Boolean(
    message?.includes('GitHub API rate limit reached') && message.includes('Anonymous requests'),
  )
}
