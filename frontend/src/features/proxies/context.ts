import { inject, type Component, type InjectionKey, type Ref } from 'vue'
import type { NodeDelaySample } from '../../shared/nodeDelay'

export interface ProxyContext {
  running: Readonly<Ref<boolean>>
  loadQuality(onlyIfNeeded?: boolean): void
  nodeHistory: Component<{ name: string; history?: NodeDelaySample[] }>
  nodeOrigin: Component<{ name: string }>
  subscriptionSource: Component<{ name: string }>
}

export const proxyContextKey: InjectionKey<ProxyContext> = Symbol('proxy-context')

export function useProxyContext() {
  const context = inject(proxyContextKey)
  if (!context) throw new Error('Runtime proxy controls need a proxy context')
  return context
}
