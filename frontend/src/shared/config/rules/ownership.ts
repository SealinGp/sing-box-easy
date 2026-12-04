import type { Ref } from 'vue'

export interface RuleOwner {
  id: string
  name: string
}
export interface RuleRow {
  index: number
  end: number
  owner?: RuleOwner
  partial?: boolean
  servers: string[]
}

export interface RuleOwnership {
  ready: Readonly<Ref<boolean>>
  error: Readonly<Ref<string>>
  refreshOwners(): Promise<void>
  rowsFor(rules: Record<string, unknown>[], section: 'dns' | 'route'): RuleRow[]
}
