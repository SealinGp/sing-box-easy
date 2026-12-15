import { computed, inject, ref, watch, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirm } from '../../shared/ui/useConfirm'
import { ApiError } from '../../shared/runtime/envelope'
import { subscriptionService } from './client'
import { subProbeService } from './probeClient'
import type { Subscription, SubscriptionUpdateResult } from './model'
import { summarizeUpdate, updateSubscriptionsSequentially } from './internal/subscriptionUpdate'

type Phase =
  | 'waiting'
  | 'updating'
  | 'probing'
  | 'done'
  | 'probe_failed'
  | 'fetch_failed'
  | 'empty_feed'
  | 'restart_failed'
  | 'check_required'
  | 'skipped'
interface Row {
  id: string
  name: string
  phase: Phase
  diff?: Pick<SubscriptionUpdateResult, 'added' | 'updated' | 'deleted'>
}
type Target = Pick<Subscription, 'id' | 'name' | 'probe_enabled'>
const retryable = (row: Row) => row.phase === 'fetch_failed' || row.phase === 'empty_feed'
const inFlight = (row: Row) => ['waiting', 'updating', 'probing'].includes(row.phase)
export function createSubscriptionJobs(
  update = (id: string) => subscriptionService.updateSubscriptionContent(id),
  probe = (sub: Target, fail: () => void) => subProbeService.runAfterRefresh(sub, fail),
  pause?: (ms: number) => Promise<void>,
) {
  const rows = ref<Row[]>([])
  const busy = ref(false)
  const finished = ref(0)
  const completed = computed(() => rows.value.filter((r) => !inFlight(r)).length)
  const issues = computed(() => rows.value.filter((r) => !inFlight(r) && r.phase !== 'done').length)
  const activeIds = computed(() => (busy.value ? rows.value.filter(inFlight).map((r) => r.id) : []))
  let disposed = false
  function dispose() {
    disposed = true
    rows.value = []
  }
  async function start(input: Target[], confirm: () => Promise<boolean>, retry = false) {
    if (disposed || busy.value || !input.length) return
    const targets = input
      .filter((s) => !retry || rows.value.some((row) => row.id === s.id && retryable(row)))
      .map(({ id, name, probe_enabled }) => ({ id, name, probe_enabled }))
    if (!targets.length) return
    busy.value = true
    try {
      if (!(await confirm()) || disposed) return
      if (retry) {
        for (const row of rows.value)
          if (targets.some((s) => s.id === row.id)) row.phase = 'waiting'
      } else rows.value = targets.map(({ id, name }) => ({ id, name, phase: 'waiting' }))
      let stopped = false
      await updateSubscriptionsSequentially(
        targets,
        async (sub) => {
          if (disposed) return
          const row = rows.value.find((r) => r.id === sub.id)!
          if (stopped) {
            row.phase = 'skipped'
            return
          }
          row.phase = 'updating'
          try {
            const { data } = await update(sub.id)
            if (disposed) return
            row.diff = { added: data.added, updated: data.updated, deleted: data.deleted }
            if (data.restarted === false) {
              row.phase = 'restart_failed'
              stopped = true
              return
            }
          } catch (e) {
            const code =
              e instanceof ApiError ? (e.data as { reason?: string } | null)?.reason : undefined
            row.phase =
              code === 'fetch_failed' || code === 'empty_feed' || code === 'restart_failed'
                ? code
                : 'check_required'
            stopped = !retryable(row)
            return
          }
          row.phase = 'probing'
          let failed = false
          try {
            await probe(sub, () => {
              failed = true
            })
          } catch {
            failed = true
          }
          row.phase = failed ? 'probe_failed' : 'done'
        },
        (ms) =>
          disposed || stopped
            ? Promise.resolve()
            : pause
              ? pause(ms)
              : new Promise((resolve) => setTimeout(resolve, ms)),
      )
      if (!disposed) finished.value++
    } finally {
      busy.value = false
    }
  }
  return { rows, busy, finished, completed, issues, activeIds, start, dispose }
}
export const jobsKey: InjectionKey<ReturnType<typeof createSubscriptionJobs>> =
  Symbol('subscriptionJobs')

export function useSubscriptionJobs(reload?: () => Promise<unknown>) {
  const context = inject(jobsKey)
  if (!context) throw Error('Subscription jobs require a dashboard')
  const jobs = context
  const { t } = useI18n()
  const { confirm } = useConfirm()
  if (reload)
    watch(jobs.finished, () => {
      void reload()
    })
  function run(items: Target[], retry = false) {
    return jobs.start(
      items,
      () =>
        confirm({
          title: items.length === 1 ? items[0]!.name : t('subscriptions.updateAll'),
          message: t('managed.jobs.confirm', { n: items.length }),
          confirmLabel: t('subscriptions.update'),
        }),
      retry,
    )
  }
  const statuses = computed(() =>
    Object.fromEntries(
      jobs.rows.value.map((row) => {
        const state = inFlight(row)
          ? ('updating' as const)
          : row.phase === 'done'
            ? ('ok' as const)
            : ('error' as const)
        const message = [
          row.diff ? summarizeUpdate(row.diff, t) : '',
          row.phase === 'done' ? '' : t('managed.jobs.' + row.phase),
        ]
          .filter(Boolean)
          .join(' · ')
        return [row.id, { state, message, retry: retryable(row) }]
      }),
    ),
  )
  function dismiss() {
    if (!jobs.busy.value) jobs.rows.value = []
  }
  return { ...jobs, run, statuses, dismiss }
}
