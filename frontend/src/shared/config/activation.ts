import { ref, shallowRef, type InjectionKey } from 'vue'
import { changes, type Revisions } from './downloads/client'

export const restartKey: InjectionKey<() => Promise<unknown>> = Symbol('restartCore')

export function createActivation(read: () => Promise<Revisions>) {
  const current = shallowRef<Revisions>()
  const checking = ref(false)
  const busy = ref(false)
  const issue = ref('')
  let generation = 0
  let session = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: Promise<Revisions | undefined> | undefined
  function refresh(force = false) {
    clearTimeout(timer)
    if (!force && pending) return pending
    const key = ++generation
    checking.value = true
    pending = read()
      .catch(() => undefined)
      .then((value) => {
        if (key !== generation) return
        current.value = value
        checking.value = false
        pending = undefined
        return value
      })
    return pending
  }
  function schedule() {
    if (busy.value) return
    clearTimeout(timer)
    timer = setTimeout(() => void refresh(true), 150)
  }
  function reset() {
    generation++
    session++
    clearTimeout(timer)
    current.value = undefined
    pending = undefined
    busy.value = checking.value = false
    issue.value = ''
  }
  async function restart(run: () => Promise<unknown>) {
    const expected = current.value
    if (busy.value || expected?.state !== 'pending') return
    const id = session
    busy.value = true
    issue.value = ''
    try {
      const latest = await refresh(true)
      if (id !== session) return
      if (
        latest?.state !== 'pending' ||
        latest.saved !== expected.saved ||
        latest.active !== expected.active ||
        latest.started !== expected.started
      ) {
        issue.value = 'changed'
        return
      }
      try {
        await run()
      } catch {
        if (id === session) issue.value = 'restartFailed'
      }
      for (const delay of [0, 700, 1800]) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
        if (id !== session) return
        const result = await refresh(true)
        if (id !== session) return
        if (result?.saved && result.saved !== expected.saved) {
          issue.value = 'changed'
          break
        }
        if (result?.state === 'applied' || issue.value) break
      }
    } finally {
      if (id === session) busy.value = false
    }
  }
  return { current, checking, busy, issue, refresh, restart, schedule, reset }
}

export const activation = createActivation(changes.revisions)
