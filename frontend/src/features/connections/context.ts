import { inject, type Component, type InjectionKey, type Ref } from 'vue'

import type { ConnectionRow } from './model'

export const traceKey: InjectionKey<(row: ConnectionRow, label: string) => void> = Symbol('trace')

export interface ConnectionContext {
  running: Readonly<Ref<boolean>>
  labels: Readonly<Ref<Record<string, string>>>
  loadLabels(): Promise<void>
  saveLabel(ip: string, label: string): Promise<unknown>
  ruleSetTags: Readonly<Ref<ReadonlySet<string>>>
  isGroup(name: string): boolean
  refreshLinks(): void
  proxyInspector: Component
  connectionChecks: Component
  resolvePolicy: (
    fingerprint: string,
    index: number,
  ) => Promise<{ id: string; name: string } | undefined>
}

export const connectionContextKey: InjectionKey<ConnectionContext> = Symbol('connection-context')

export function useConnectionContext() {
  const context = inject(connectionContextKey)
  if (!context) throw new Error('The Connections screen needs a connection context')
  return context
}
