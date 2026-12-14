// Unit mass, critical damping. Response controls the speed independently
// of the frame rate. Retargeting carries both position and velocity forward.
export interface SpringState {
  position: number
  velocity: number
}

export function sampleSpring(
  from: SpringState,
  target: number,
  responseMs: number,
  elapsedMs: number,
): SpringState {
  const omega = (2 * Math.PI) / responseMs
  const displacement = from.position - target
  const slope = from.velocity + omega * displacement
  const offset = displacement + slope * elapsedMs
  const decay = Math.exp(-omega * elapsedMs)
  return {
    position: target + offset * decay,
    velocity: (slope - omega * offset) * decay,
  }
}

// The production CSS optimizer can write 260ms as .26s.
export function responseMs(token: string, fallback: number): number {
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(token.trim())
  if (!match) return fallback
  const duration = Number(match[1]) * (match[2] === 's' ? 1000 : 1)
  return duration > 0 ? duration : fallback
}
