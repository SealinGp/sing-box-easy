const key = 'sb_token'

export function createSession(
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  location: () => Pick<Location, 'pathname' | 'assign'>,
) {
  let redirecting = false
  function clearToken() {
    storage().removeItem(key)
  }
  return {
    getToken: () => storage().getItem(key),
    setToken(token: string) {
      storage().setItem(key, token)
      redirecting = false
    },
    clearToken,
    onUnauthorized() {
      clearToken()
      if (redirecting || location().pathname.endsWith('/login')) return
      redirecting = true
      location().assign('/login')
    },
  }
}

export const session = createSession(
  () => localStorage,
  () => window.location,
)
