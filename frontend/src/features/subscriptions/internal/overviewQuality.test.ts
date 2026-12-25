import { expect, test } from 'bun:test'
import { overviewQuality } from './overviewQuality'

function sample(reachable: number, total: number) {
  return { probe: { at: '', reachable, total, avg_ms: 0, min_ms: 0, max_ms: 0 } }
}

test('counts tested nodes across feeds, including outages but excluding missing samples', () => {
  expect(overviewQuality([sample(1, 1), sample(0, 9), sample(0, 0), { probe: null }])).toEqual({
    total: 10,
    reachable: 1,
    sampled: 2,
  })
  expect(overviewQuality([sample(0, 0), { probe: null }])).toBeNull()
})
