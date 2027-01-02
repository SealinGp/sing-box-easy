import type { ClashAPI } from '../shared/config/document'
import type { Revisions } from '../shared/config/downloads/client'

export const localController = '127.0.0.1:9090'
export function controllerDraft(value: ClashAPI) {
  return {
    address: value.external_controller?.trim() || localController,
    secret: value.secret ?? '',
    mode: value.default_mode || 'rule',
  }
}
export function withController(
  value: ClashAPI,
  draft: ReturnType<typeof controllerDraft>,
  custom: boolean,
) {
  const next = { ...value, external_controller: custom ? draft.address.trim() : localController }
  if (custom) {
    if (draft.secret !== (value.secret ?? '')) next.secret = draft.secret
    if (draft.mode !== (value.default_mode || 'rule')) next.default_mode = draft.mode
  }
  return next
}
export function validController(address: string) {
  const match = /^(?:[\w.-]+|\[[\da-f:]+\])?:(\d+)$/i.exec(address.trim())
  return !!match && Number(match[1]) > 0 && Number(match[1]) <= 65535
}
export function activationLabel(configured: boolean, running: boolean, custom: boolean) {
  if (custom && configured) return running ? 'saveRestart' : 'saveStart'
  if (!configured) return running ? 'enableRestart' : 'enableStart'
  return running ? 'restart' : 'start'
}
// Only attribute the new revision to this click if it immediately follows the
// checked snapshot. Another save before activation needs a new user decision.
export function ownSave(before: Revisions, after: Revisions) {
  return (
    !!after.saved &&
    after.saved === after.change?.revision &&
    after.change.previous === before.saved &&
    after.change.sections?.length === 1 &&
    after.change.sections[0] === 'experimental'
  )
}
