import { describe, test, expect } from 'bun:test'
import { sampleSpring, responseMs } from './spring'

describe('fluid editor motion', () => {
  for (const target of [0, 1]) {
    test('approaches ' + target + ' without overshoot at different refresh rates', () => {
      const start = { position: 1 - target, velocity: 0 }
      for (const hz of [30, 60, 120]) {
        let distance = 1
        for (let frame = 0; frame <= hz; frame++) {
          const { position } = sampleSpring(start, target, 260, (frame * 1000) / hz)
          expect(position).toBeGreaterThanOrEqual(0)
          expect(position).toBeLessThanOrEqual(1)
          expect(Math.abs(position - target)).toBeLessThanOrEqual(distance)
          distance = Math.abs(position - target)
        }
        expect(distance).toBeLessThan(1e-6)
      }
    })
  }

  test('reversing a moving panel preserves both position and velocity', () => {
    const moving = sampleSpring({ position: 0, velocity: 0 }, 1, 260, 75)
    expect(moving.velocity).toBeGreaterThan(0)
    expect(sampleSpring(moving, 0, 220, 0)).toEqual(moving)
    const closing = sampleSpring(moving, 0, 220, 65)
    expect(closing.velocity).toBeLessThan(0)
    const reopen = sampleSpring(closing, 1, 260, 0)
    expect(reopen.position).toBeCloseTo(closing.position, 10)
    expect(reopen.velocity).toBeCloseTo(closing.velocity, 10)
    expect(sampleSpring(reopen, 1, 260, 350).position).toBeCloseTo(1, 2)
  })
})

test('production and dev CSS response tokens yield the same milliseconds', () => {
  expect(responseMs('260ms', 150)).toBe(260)
  expect(responseMs(' .26s ', 150)).toBe(260)
  expect(responseMs('0.22s', 150)).toBe(220)
  expect(responseMs('', 150)).toBe(150)
})
