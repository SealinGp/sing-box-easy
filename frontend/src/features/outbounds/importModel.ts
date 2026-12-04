import type { Outbound } from '../../shared/config/outbound'

export interface OutboundGroup {
  tag: string
  type: 'selector' | 'urltest' | 'direct' | 'block'
  outbounds?: string[]
  [key: string]: any
}

export interface ParsedNode {
  protocol: string
  outbound: Outbound
}
