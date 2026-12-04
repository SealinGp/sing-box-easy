export interface ServiceStatus {
  status: 'running' | 'stopped' | 'unknown'
  running?: boolean
  pid?: number
  uptime?: string
  // Unix seconds when the process started; 0/undefined when unknown or stopped.
  started_at?: number
  version?: string
}
