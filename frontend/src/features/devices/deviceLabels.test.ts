import { afterEach, expect, spyOn, test } from 'bun:test'
import { createPinia, setActivePinia } from 'pinia'
import { deviceLabelsClient } from './client'
import { useDeviceLabelsStore } from './deviceLabels'
import type { BasicResponse } from '../../shared/runtime/envelope'
const restorers: Array<{ mockRestore(): void }> = []
afterEach(() => {
  restorers.splice(0).forEach((spy) => spy.mockRestore())
})

test('a delayed initial read cannot overwrite a completed device rename', async () => {
  setActivePinia(createPinia())
  let resolve!: (value: BasicResponse<Record<string, string>>) => void
  restorers.push(
    spyOn(deviceLabelsClient, 'getDeviceLabels').mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    ),
  )
  restorers.push(
    spyOn(deviceLabelsClient, 'setDeviceLabel').mockResolvedValue({
      code: 0,
      msg: 'success',
      data: { ip: '192.0.2.1', name: 'Mac' },
    }),
  )
  const store = useDeviceLabelsStore()
  const loading = store.load()
  await store.save('192.0.2.1', 'Mac')
  resolve({ code: 0, msg: 'success', data: { '192.0.2.1': 'Old', '192.0.2.2': 'TV' } })
  await loading
  expect(store.labels['192.0.2.1']).toBe('Mac')
  expect(store.labels['192.0.2.2']).toBe('TV')
})

test('failed persistence retains the last saved label', async () => {
  setActivePinia(createPinia())
  const store = useDeviceLabelsStore()
  store.labels = { '192.0.2.1': 'Mac' }
  restorers.push(
    spyOn(deviceLabelsClient, 'setDeviceLabel').mockRejectedValue(new Error('offline')),
  )
  await expect(store.save('192.0.2.1', 'Changed')).rejects.toThrow('offline')
  expect(store.labels['192.0.2.1']).toBe('Mac')
})
