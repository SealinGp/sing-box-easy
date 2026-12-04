import { expect, spyOn, test } from 'bun:test'
import { effectScope, ref } from 'vue'
import { subscriptionService } from './client'
import { useNodeSubscriptionSummary } from './useNodeSubscriptionSummary'

test('late subscription reads cannot replace the current node or reopen a closed summary', async () => {
  type Result = Awaited<ReturnType<typeof subscriptionService.getSubscriptionByID>>
  const pending = new Map<string, (value: Result) => void>()
  const read = spyOn(subscriptionService, 'getSubscriptionByID').mockImplementation(
    (id) => new Promise((resolve) => pending.set(id, resolve)),
  )
  const reply = (id: string) =>
    pending.get(id)!({ code: 0, msg: '', data: { id, name: id, url: '', update_interval: '1h' } })
  const scope = effectScope()
  try {
    const name = ref('A | sub_a')
    const summary = scope.run(() => useNodeSubscriptionSummary(() => name.value))!
    const first = summary.loadSubscription()
    name.value = 'B | sub_b'
    const second = summary.loadSubscription()
    reply('sub_b')
    await second
    reply('sub_a')
    await first
    expect(summary.subscriptionName.value).toBe('sub_b')

    name.value = 'C | sub_c'
    const closed = summary.loadSubscription()
    summary.close()
    reply('sub_c')
    await closed
    expect(summary.subscription.value).toBeNull()
    expect(summary.subscriptionLoading.value).toBe(false)

    name.value = 'direct'
    await summary.loadSubscription()
    expect(read).toHaveBeenCalledTimes(3)
  } finally {
    scope.stop()
    read.mockRestore()
  }
})
