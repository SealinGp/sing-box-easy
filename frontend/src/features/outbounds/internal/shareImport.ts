import { apiService } from '../../../shared/runtime/http'
import type { BasicResponse } from '../../../shared/runtime/envelope'

export interface ImportRow {
  tag: string
  type: string
  server?: string
  server_port?: number
}

export interface ImportCounts {
  added_count: number
  skipped_count?: number
}

export function isShareInput(input: string) {
  return /#node-share=/i.test(input) && /^https?:/i.test(input.trim())
}

export function newClaimId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export async function previewShare(link: string) {
  const response = await apiService.post<BasicResponse<{ nodes: ImportRow[] }>>(
    '/node-shares/preview',
    { link },
  )
  return response.data.data.nodes
}

export async function importShare(link: string, tags: string[], claimId: string) {
  const response = await apiService.post<BasicResponse<ImportCounts>>('/node-shares/import', {
    link,
    tags,
    claim_id: claimId,
  })
  return response.data.data
}

// Keep only the last in-flight selection for re-pasting after a lost response.
// The fragment key and node credentials never enter browser storage.
interface PendingClaim {
  share: string
  id: string
  expires: number
  rows: ImportRow[]
}
const pendingKey = 'pending-node-import'
function identity(link: string) {
  return link.split('#node-share=')[0] + '#' + link.split('#node-share=')[1]?.split('.')[0]
}
export function savePending(link: string, id: string, rows: ImportRow[]) {
  try {
    const pending: PendingClaim = { share: identity(link), id, expires: Date.now() + 600000, rows }
    sessionStorage.setItem(pendingKey, JSON.stringify(pending))
  } catch {}
}
export function readPending(link: string): PendingClaim | undefined {
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null') as PendingClaim | null
    if (pending?.share === identity(link) && pending.expires > Date.now()) return pending
  } catch {}
}
export function clearPending(link: string) {
  if (readPending(link)) sessionStorage.removeItem(pendingKey)
}
