import { ref, shallowRef } from 'vue'
import type { DnsProbeRequest, DnsProbeResult } from './dnsprobe'

export function createDnsCheck(
  probe: (input: DnsProbeRequest, signal: AbortSignal) => Promise<DnsProbeResult>,
) {
  return createSampleCheck(async (input: DnsProbeRequest, signal) => {
    const response = await probe(input, signal)
    // The controller can return predictions even when the live lookup failed.
    if (response.live_error || !response.live) throw new Error('No live DNS evidence')
    return response
  })
}

export function createSampleCheck<Input, Result>(
  probe: (input: Input, signal: AbortSignal) => Promise<Result>,
) {
  const busy = ref(false)
  const failure = ref('')
  const result = shallowRef<Result>()
  const checked = ref(0)
  const stale = ref(false)
  let controller: AbortController | undefined
  function invalidate() {
    controller?.abort()
    busy.value = false
    failure.value = ''
    stale.value = !!result.value
  }
  async function run(input?: Input) {
    if (!input || busy.value) return
    const active = new AbortController()
    controller = active
    busy.value = true
    failure.value = ''
    try {
      const response = await probe(input, active.signal)
      if (active.signal.aborted) return
      result.value = response
      checked.value = Date.now()
      stale.value = false
    } catch (e) {
      if (active.signal.aborted) return
      stale.value = !!result.value
      failure.value = (e as { code?: string })?.code === 'ECONNABORTED' ? 'timeout' : 'failed'
    } finally {
      if (!active.signal.aborted) busy.value = false
    }
  }
  return { busy, failure, result, checked, stale, invalidate, run }
}
