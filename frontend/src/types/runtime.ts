/**
 * Wire types for the /runtime endpoints: what the RUNNING sing-box is doing,
 * as opposed to what the config document says.
 */

export interface NodeDelaySample {
  time: string
  delay: number
  success?: boolean
  source?: string
  test_url?: string
}

export interface RuntimeMember {
  name: string
  /** sing-box's display name: "VLESS", "URLTest", … Empty when the running config has no such outbound. */
  type: string
  /** Last URL-test latency in ms; 0 means untested or failed. */
  delay: number
  /** True when the member is itself a group. */
  group: boolean
  /** Observations retained by sing-box, not the subscription's aggregate. */
  history?: NodeDelaySample[]
}

export interface RuntimeGroup {
  auto_selection?: AutoSelectionStatus
  name: string
  type: string
  /** The member currently in use. */
  now: string
  /** Latency of the node `now` ultimately resolves to. */
  delay: number
  /** Only selectors can be switched by hand. */
  switchable: boolean
  members: RuntimeMember[]
}

export interface RuntimeProxies {
  groups: RuntimeGroup[]
  /** False when `experimental.cache_file` is off: a selection is lost on restart. */
  selection_persisted: boolean
}

export interface NodeDelay {
  name: string
  delay: number
}

export interface GroupDelays {
  group: string
  /** Members that did not answer are absent. */
  delays: Record<string, number>
}

export interface AutoSelectionStatus {
  enabled: boolean
  interval_seconds: number
  previous?: string
  last_switch_reason?: string
  last_switch_to?: string
  reason:
    | 'failover'
    | 'confirming'
    | 'cooldown'
    | 'no_improvement'
    | 'no_healthy_candidate'
    | 'disabled'
    | 'waiting'
    | 'no_candidate'
    | 'retained'
    | 'switched'
    | 'fallback_retained'
    | 'fallback_switched'
    | 'error'
    | 'group_missing'
  last_checked?: string
  next_check?: string
  last_switched?: string
  selected?: string
  error?: string
}
