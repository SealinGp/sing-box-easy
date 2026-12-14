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

// The pristine snapshot predates the options request. Compare it against
// the same initial mode even when the user switches between local and remote.
function normalizedRule(session: RuleSetSession, initial?: RuleSetSession['client']['initial']) {
  const rule = { ...session.rule }
  if (!session.client.initial && initial === 'inline') rule.http_client ??= { engine: 'go' }
  return rule
}

export function trackRuleSet(
  session: RuleSetSession,
  initial?: RuleSetSession['client']['initial'],
) {
  return { ...normalizedRule(session, initial), creating: session.client.creating }
}

export function projectRuleSet(
  session: RuleSetSession,
  original?: RuleSet,
  initial?: RuleSetSession['client']['initial'],
) {
  return ruleSetPayload(normalizedRule(session, initial), original)
}
