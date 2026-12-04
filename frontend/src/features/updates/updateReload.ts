// Store viewport fractions so the closing circle can follow a resized window.
export interface UpdateOrigin {
  x: number
  y: number
}

export const viewportCenter: UpdateOrigin = { x: 0.5, y: 0.5 }
const key = 'sbe-update-reload'

export function reloadUpdatedPage(origin: UpdateOrigin) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ url: location.href, origin }))
  } catch {
    // Storage is optional. The new bundle must still be loaded.
  }
  location.reload()
}

export function consumeUpdateReload(): UpdateOrigin | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    sessionStorage.removeItem(key)
    // Earlier bundles recorded only the URL.
    if (raw === location.href) return viewportCenter
    const { url, origin } = JSON.parse(raw)
    if (url !== location.href) return null
    const fraction = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1
    return fraction(origin?.x) && fraction(origin?.y) ? origin : viewportCenter
  } catch {
    return null
  }
}
