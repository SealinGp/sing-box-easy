import type { RuleSet } from '../../../shared/config/routeConfig'
import { ruleSetPayload, type ClientMode } from '../../../shared/config/downloads/model'

export interface RuleSetSession {
  rule: RuleSet
  client: {
    initial?: 'inline' | 'default'
    creating?: { name: string; detour: string }
  }
}

// New remote sets start with an inline Go client when the server has no
// default. After that, an absent http_client is an explicit default choice.
export function initializeClient(session: RuleSetSession, hasDefault: boolean) {
  if (session.client.initial) return
  session.client.initial = hasDefault ? 'default' : 'inline'
  if (!hasDefault && session.rule.http_client === undefined) {
    session.rule.http_client = { engine: 'go' }
  }
}

export function clientMode(rule: RuleSet): ClientMode {
  if (rule.download_detour) return 'keep'
  if (typeof rule.http_client === 'string') return 'existing'
  if (rule.http_client && Object.keys(rule.http_client).length) return 'inline'
  return 'default'
}

export function projectRuleSet(
  session: RuleSetSession,
  original?: RuleSet,
  initial?: 'inline' | 'default',
) {
  const result = ruleSetPayload(session.rule, original)
  // The pristine snapshot predates the options request. Compare it against
  // the same initial mode without putting UI or child state in the payload.
  if (!original && !session.client.initial && initial === 'inline' && result.type === 'remote') {
    result.http_client ??= { engine: 'go' }
  }
  return result
}
