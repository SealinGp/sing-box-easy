import { expect, test } from 'bun:test'
import { effectScope, nextTick, shallowRef } from 'vue'
import type { TrackedConnection } from '../utils/connectionsTable'
import { useConnectionDetail } from './useConnectionDetail'

const row: TrackedConnection = {
  id: 'A',
  host: 'example.test',
  source_ip: '192.0.2.1',
  source_port: '1000',
  destination_ip: '192.0.2.2',
  destination_port: '443',
  network: 'tcp',
  rule: 'final',
  chains: ['direct'],
  inbound: 'tun',
  process_path: '',
  start: 1,
  upload: 0,
  download: 0,
  up_rate: 0,
  down_rate: 0,
  fresh: false,
  closed: false,
  closedAt: 0,
}

test('keeps the outgoing detail while closing and opens the latest selection', async () => {
  const selected = shallowRef<TrackedConnection>()
  const scope = effectScope()
  try {
    const { detail, open, collapsed } = scope.run(() => useConnectionDetail(() => selected.value))!
    selected.value = row
    await nextTick()
    expect(open.value).toBe(true)
    selected.value = { ...row, id: 'B' }
    await nextTick()
    expect(open.value).toBe(false)
    expect(detail.value).toBe(row)

    selected.value = { ...row, download: 42 }
    await nextTick()
    expect(open.value).toBe(true)
    expect(detail.value?.download).toBe(42)

    selected.value = { ...row, id: 'B' }
    await nextTick()
    selected.value = { ...row, id: 'C' }
    await nextTick()
    expect(detail.value?.id).toBe('A')
    collapsed()
    expect(detail.value?.id).toBe('C')
    expect(open.value).toBe(true)

    selected.value = undefined
    await nextTick()
    expect(open.value).toBe(false)
    expect(detail.value?.id).toBe('C')
    collapsed()
    expect(detail.value).toBeUndefined()
  } finally {
    scope.stop()
  }
})
