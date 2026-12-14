export interface TransportPolicy {
  getToken(): string | null
  onMutation?(url: string): void
  onUnauthorized(): void
  onConfigProblem(data: unknown, message: string): void
}

let installed: TransportPolicy | undefined

export function installTransportPolicy(policy: TransportPolicy) {
  installed = policy
}

export function transportPolicy(): TransportPolicy {
  if (!installed) throw new Error('Install the transport policy before opening a request')
  return installed
}
