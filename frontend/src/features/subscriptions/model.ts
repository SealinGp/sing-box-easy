export interface Subscription {
  id: string
  name: string
  url: string
  update_interval: string
  // Whether the cron auto-updater refreshes this subscription on its interval.
  auto_update?: boolean
  last_update?: string
  // Generic account metadata (traffic/expiry/reset) extracted from the feed's
  // loopback "info nodes". Provider-defined keys, stored & shown verbatim.
  info?: { key: string; value: string }[]
  // How the URL is fetched on censored networks: '' = direct, 'clean_dns'
  // resolves via DoH then dials by IP, 'proxy' fetches through proxy_url.
  fetch_mode?: '' | 'clean_dns' | 'proxy'
  proxy_url?: string
  // The provider's own site (top up / renew / notices). Auto-filled from the
  // feed on refresh while empty; an operator edit is never overwritten. Always
  // pass it through `safeExternalUrl` before putting it in an href — it is
  // third-party text.
  official_url?: string
  /**
   * Whether the quality prober samples this subscription's nodes. Defaults to
   * true server-side for a new subscription — an opt-in metric would leave the
   * quality chart empty on every fresh install.
   */
  probe_enabled?: boolean
  /**
   * The https latency target for this subscription. Empty means the default
   * (https://www.gstatic.com/generate_204).
   *
   * MUST be https, and the backend rejects anything else: sing-box silently
   * discards an http:// delay-test URL and substitutes its own default, so an
   * accepted http value would report latency for an endpoint nobody chose.
   */
  probe_url?: string
}

// Payload of GET/PUT /settings/subscription-info-keywords.
//
// `keywords` is the effective list actually used to tell an account-metadata
// entry ("剩余流量：4.7 TB") apart from a proxy node — it equals `defaults`
// while `using_defaults` is true, and the operator's override otherwise.
export interface SubscriptionInfoKeywords {
  keywords: string[]
  defaults: string[]
  using_defaults: boolean
  limits?: {
    max_keywords: number
    max_length: number
  }
}

// Response payload for POST /subscriptions/:id/update.
// Backend computes a 3-way diff (add/update/delete) and returns both the
// raw tags/keys and pre-computed counts.
export interface SubscriptionUpdateResult {
  message: string
  id: string
  added_tags: string[] | null
  updated_tags: string[] | null
  deleted_keys: string[] | null
  added: number
  updated: number
  deleted: number
  restarted: boolean
}
