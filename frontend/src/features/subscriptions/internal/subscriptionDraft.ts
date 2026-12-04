import type { Subscription } from '../model'
import { isLinkableSiteInput } from '../../../utils/safeExternalUrl'
import { parseDurationToHours, isValidDuration } from '../../../plugins/dayjs'

export interface SubscriptionDraft {
  name: string
  url: string
  official_url: string
  auto_update: boolean
  update_interval: string
  fetch_mode: '' | 'clean_dns' | 'proxy'
  proxy_url: string
  probe_enabled: boolean
  probe_url: string
}

export function createDraft(subscription?: Subscription): SubscriptionDraft {
  return {
    name: subscription?.name ?? '',
    url: subscription?.url ?? '',
    official_url: subscription?.official_url ?? '',
    auto_update: subscription ? (subscription.auto_update ?? false) : true,
    update_interval: subscription?.update_interval ?? '24h',
    fetch_mode: subscription?.fetch_mode ?? '',
    proxy_url: subscription?.proxy_url ?? '',
    probe_enabled: subscription?.probe_enabled ?? true,
    probe_url: subscription?.probe_url ?? '',
  }
}

export function validateDraft(draft: SubscriptionDraft, t: (key: string) => string) {
  const errors: Record<string, string> = {}

  if (!draft.name.trim()) {
    errors.name = t('subscriptions.validation.nameRequired')
  }

  if (!draft.url.trim()) {
    errors.url = t('subscriptions.validation.urlRequired')
  } else {
    // The backend fetches this URL server-side. Reject non-http(s) schemes
    // (file://, gopher://, etc.) to avoid SSRF / local-file disclosure.
    try {
      const parsed = new URL(draft.url)
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        errors.url = t('subscriptions.validation.urlScheme')
      }
    } catch {
      errors.url = t('subscriptions.validation.urlInvalid')
    }
  }

  // The official site ends up in an href, so the same http(s)-only rule the
  // backend enforces on save is applied here — the operator gets the error at
  // the field instead of a rejected request. A bare domain is accepted, since
  // that is what the backend stores after promoting it to https.
  if (draft.official_url.trim() && !isLinkableSiteInput(draft.official_url)) {
    errors.official_url = t('subscriptions.validation.officialUrlScheme')
  }

  // The latency target must be https. sing-box silently discards an http://
  // delay-test URL and substitutes its own default, so an accepted http value
  // would report latency for an endpoint the operator never chose. The backend
  // enforces this too; checking here puts the error on the field.
  if (draft.probe_enabled && draft.probe_url.trim()) {
    try {
      const parsed = new URL(draft.probe_url.trim())
      if (parsed.protocol !== 'https:') {
        errors.probe_url = t('subProbe.validation.urlScheme')
      }
    } catch {
      errors.probe_url = t('subProbe.validation.urlInvalid')
    }
  }

  // Validate update_interval format if auto_update is enabled
  if (draft.auto_update) {
    if (!draft.update_interval) {
      errors.update_interval = t('subscriptions.validation.intervalRequired')
    } else if (!isValidDuration(draft.update_interval)) {
      errors.update_interval = t('subscriptions.validation.intervalInvalid')
    } else {
      const hours = parseDurationToHours(draft.update_interval)
      if (hours && hours < 1) {
        errors.update_interval = t('subscriptions.validation.intervalMin')
      }
    }
  }

  return errors
}

export function subscriptionPayload(draft: SubscriptionDraft) {
  return {
    name: draft.name,
    url: draft.url,
    official_url: draft.official_url.trim(),
    auto_update: draft.auto_update,
    update_interval: draft.auto_update ? draft.update_interval : '24h',
    fetch_mode: draft.fetch_mode,
    // proxy_url only matters in proxy mode; send empty otherwise.
    proxy_url: draft.fetch_mode === 'proxy' ? draft.proxy_url.trim() : '',
    probe_enabled: draft.probe_enabled,
    probe_url: draft.probe_enabled ? draft.probe_url.trim() : '',
  }
}
