import { LIST_MATCHER_KEYS } from '../../../schemas/routeRuleMatcherInventory'
import type { RouteRule } from '../../../shared/config/routeConfig'

// sing-box accepts scalar OR array on the wire for every list-like matcher
// (e.g. "inbound": "dns-in" is equivalent to ["dns-in"]). The backend
// round-trips whatever shape lives in config.json, so coerce to arrays at the
// boundary. Without this: `.join()` crashes on strings, and `[...str]`
// silently splits "dns-in" into characters in startEditRule.
function toArray<T>(v: T | T[] | undefined | null): T[] | undefined {
  if (v === undefined || v === null) return undefined
  return Array.isArray(v) ? v : [v]
}

// Input is the raw wire payload (scalar-or-array), output matches RouteRule
// (post-normalization, arrays only). Cast on entry because the wire shape is
// intentionally not captured in the TS contract — see the note on RouteRule.
//
// Driven by the inventory rather than a hand-kept key list: the list used to
// name 16 matchers, so any other one loaded as a scalar — e.g.
// `"source_mac_address": "00:00:00:00:00:00"` — rendered as an empty chips box
// while still living in the rule. `sniffer` is the one action field that shares
// the scalar-or-array shape.
const LIST_KEYS = [...LIST_MATCHER_KEYS, 'sniffer']

export function normalizeRouteRule(rule: RouteRule): RouteRule {
  const raw = rule as Record<string, unknown>
  const next: Record<string, unknown> = { ...raw }
  for (const key of LIST_KEYS) {
    if (key in raw) next[key] = toArray(raw[key])
  }
  return next as RouteRule
}

/** A copy whose list values are fresh arrays, so edits cannot reach `rules`. */
export function copyRouteRule(rule: RouteRule): RouteRule {
  const raw = rule as Record<string, unknown>
  const next: Record<string, unknown> = { ...raw }
  for (const key of LIST_KEYS) {
    const value = raw[key]
    if (Array.isArray(value)) next[key] = [...value]
  }
  return next as RouteRule
}
