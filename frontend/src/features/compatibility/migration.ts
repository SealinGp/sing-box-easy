import type { Draft, Preview } from '../../shared/config/downloads/client'

export function migrationRequest(
  source: string,
  revision: string,
  choice?: Draft['choice'],
): Draft | undefined {
  if (!revision || (source === 'store_rdrc' && !choice)) return
  return {
    mode: 'migration',
    source,
    revision,
    choice: source === 'store_rdrc' ? choice : undefined,
    name: '',
    detour: '',
  }
}

export function migrationToken(
  plan: Preview | undefined,
  draft: Draft | undefined,
  canSave: boolean,
) {
  if (
    !canSave ||
    !plan ||
    plan.manual ||
    !draft ||
    plan.mode !== 'migration' ||
    plan.source !== draft.source ||
    plan.revision !== draft.revision ||
    !plan.edits.length
  )
    return
  return plan.id
}
