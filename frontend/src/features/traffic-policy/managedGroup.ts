export interface ManagedGroup {
  id: string
  name: string
  servers: string[]
  timeout: number
  fallback: 'strict' | 'general'
  source?: string
  drift?: boolean
}
