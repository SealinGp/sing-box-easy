export interface ConnectionRow {
  id: string
  network: string
  /** `<inboundType>/<inboundTag>`, e.g. "tun/tun-in". */
  inbound: string
  source_ip: string
  source_port: string
  destination_ip: string
  destination_port: string
  host: string
  process_path: string
  rule: string
  /** EXIT FIRST: the outbound the rule named, ending at the node actually dialled. */
  chains: string[]
  /** Unix ms; 0 when unknown. */
  start: number
  upload: number
  download: number
  up_rate: number
  down_rate: number
  /** First sighting: rates are 0 because there is no baseline, not because it is idle. */
  fresh: boolean
}

export interface ConnectionTotals {
  connections: number
  down_rate: number
  up_rate: number
  download_total: number
  upload_total: number
  memory: number
}

export interface ConnectionsFrame {
  at: number
  totals: ConnectionTotals
  connections: ConnectionRow[]
}
