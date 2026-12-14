export interface CoreInfo {
  installed?: CoreBuild
  running?: CoreBuild
  candidates?: CoreBuild[]
  compatibility?: CompatibilityReport
  version: string
  supported: boolean
  minimum: string
  maximum_tested: string
  capabilities: {
    dns_evaluate: boolean
    dns_respond: boolean
    dns_race: boolean
    dns_match_response: boolean
    dns_optimistic: boolean
    /** Route rule matchers added in sing-box 1.14.0. */
    route_source_mac_address: boolean
    route_source_hostname: boolean
  }
}

export interface CoreBuild {
  version: string
  prerelease?: string
  source: string
  os?: string
  arch?: string
  tags?: string[]
  sha256?: string
  schema?: {
    sha256: string
    definitions: number
    references: Record<string, number>
  }
  operations?: string[]
}

export type Impact = 'blocker' | 'warning' | 'review' | 'clear' | 'unknown'

export interface CompatibilityRule {
  guided?: boolean
  id: string
  marker?: string
  docs: string
  fixture: string
  since?: string
  removal?: string
  installed: Impact
  running: Impact
  targets?: Record<string, Impact>
  locations?: { path: string; tags?: string[] }[]
}

export interface LogEvidence {
  version: string
  count: number
  first?: string
  last?: string
}

export interface CompatibilityReport {
  download_clients?: boolean
  catalog: string
  revision: string
  rules: CompatibilityRule[]
  logs?: {
    source: string
    lines: number
    events: Record<string, LogEvidence[]>
  }
}
