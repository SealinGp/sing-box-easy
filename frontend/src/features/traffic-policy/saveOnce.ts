import { ApiError, Code } from '../../shared/runtime/envelope'
import { matchesSubmission } from './policyReview'
import type { ManagedPlan, ManagedSnapshot, trafficPolicyService } from './client'

type SaveResult =
  | { saved: false; recovery?: boolean }
  | { saved: true; label: string; snapshot?: ManagedSnapshot }
export async function saveOnce(
  service: Pick<typeof trafficPolicyService, 'commit' | 'list'>,
  plan: ManagedPlan,
  verifyOnly: boolean,
): Promise<SaveResult> {
  if (!verifyOnly) {
    try {
      const result = await service.commit(plan.command)
      if (result?.saved === true)
        return {
          saved: true,
          label:
            result.config_changed === false
              ? 'managed.ux.metadata'
              : result.config_changed
                ? 'managed.ux.saved'
                : 'managed.saved',
        }
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.code !== Code.InternalError &&
        (e.data as { reason?: string } | null)?.reason !== 'recovery_required'
      )
        throw e
    }
  }
  const snapshot = await service.list().catch(() => undefined)
  if (snapshot && matchesSubmission(plan, snapshot))
    return { saved: true, label: 'managed.ux.recovered', snapshot }
  return { saved: false, recovery: snapshot?.recovery }
}
