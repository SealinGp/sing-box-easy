import { ref, shallowRef, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApiError, Code } from '../../../shared/runtime/envelope'
import { observedSetKinds } from '../managedResolverCatalog'
import { reloadHandoff, type PolicyHandoff } from '../policyHandoff'
import {
  trafficPolicyService as service,
  type ManagedPolicy,
  type ManagedSnapshot,
} from '../client'
import { changedSections, mergePolicy, type EditableCondition } from '../policyReview'

export function usePolicyRecovery(
  snapshot: Ref<ManagedSnapshot | undefined>,
  policy: Ref<ManagedPolicy | null>,
  conditions: Ref<EditableCondition[]>,
  handoff: Ref<PolicyHandoff | undefined>,
  busy: Ref<boolean>,
  error: Ref<string>,
  feedback: Ref<string>,
  clear: () => void,
) {
  const { t } = useI18n()
  const review = shallowRef<ManagedSnapshot>()
  const sections = ref<string[]>([])
  const conflicts = ref<string[]>([])
  const reason = ref('')
  function reset() {
    review.value = undefined
    sections.value = []
    conflicts.value = []
    reason.value = ''
  }
  function fail(e: unknown) {
    if (e instanceof ApiError) {
      const code = (e.data as { reason?: string } | null)?.reason
      if (e.code === Code.Forbidden) {
        error.value = t('managed.ux.denied')
        return
      }
      if (e.code === Code.Conflict) {
        reason.value = code || 'conflict'
        if (code === 'unsupported_core') {
          error.value = t('managed.ux.unsupported')
          return
        }
        if (code === 'recovery_required') {
          error.value = t('managed.guide.recovery')
          return
        }
        if (code || (policy.value && !e.data)) {
          error.value = code ? t('managed.ux.conflict') : e.message
          return
        }
      }
    }
    error.value = e instanceof Error ? e.message : String(e)
  }
  async function refresh(keep?: boolean) {
    if (busy.value) return
    busy.value = true
    const before = snapshot.value
    const mine = policy.value
    try {
      if (!mine || !before) return
      const latest = review.value ?? (await service.list())
      if (mine !== policy.value || snapshot.value !== before) return
      if (latest.recovery) {
        error.value = t('managed.guide.recovery')
        return
      }
      if (!review.value && (before.revision !== latest.revision || reason.value)) {
        review.value = latest
        sections.value = changedSections(before, latest)
        error.value = t('managed.ux.conflict')
        return
      }
      if (handoff.value) {
        const result = reloadHandoff(latest, handoff.value, mine, before)
        if ('issue' in result) {
          error.value = t('managed.guide.' + result.issue)
          reset()
          return
        }
        const tags = [handoff.value.tag, ...Object.keys(observedSetKinds(mine, before) ?? {})]
        const changedKind = tags.some((tag) => before.set_kinds?.[tag] !== latest.set_kinds?.[tag])
        if (
          result.handoff.decision !== 'ip' &&
          (before.revision !== latest.revision || changedKind)
        )
          result.handoff.decision = ''
        handoff.value = result.handoff
        policy.value = result.draft
      } else {
        const result = mergePolicy(before, latest, mine, conditions.value, keep)
        if (!result) {
          error.value = t('managed.ux.stale')
          reset()
          return
        }
        if (result.conflicts.length && keep === undefined) {
          conflicts.value = result.conflicts
          error.value = t('managed.ux.resolve')
          return
        }
        policy.value = result.draft
        conditions.value = result.conditions
      }
      clear()
      snapshot.value = latest
      feedback.value = t('managed.guide.reloaded')
    } catch {
      error.value = t('managed.ux.readFailed')
    } finally {
      busy.value = false
    }
  }
  return { sections, conflicts, reason, reset, fail, refresh }
}
