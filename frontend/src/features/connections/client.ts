import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import { openStream, type StreamHandlers } from '../../shared/runtime/stream'
import type { ConnectionRow, ConnectionsFrame } from './model'
import type { TraceEvidence } from './trace'

export async function closeConnection(id: string) {
  await apiService.delete<BasicResponse>('/runtime/connections/' + encodeURIComponent(id))
}

export async function closeAllConnections() {
  await apiService.delete<BasicResponse>('/runtime/connections')
}

/** Opens the live connections stream: one frame per second. */
export function openConnectionsStream(
  handlers: {
    onFrame: (frame: ConnectionsFrame) => void
    onError?: StreamHandlers['onError']
    onClose?: StreamHandlers['onClose']
  },
  signal: AbortSignal,
  /** `summary: true` asks for totals only — no rows. The Overview card's mode. */
  options: { summary?: boolean } = {},
): Promise<void> {
  return openStream(`/runtime/connections/stream${options.summary ? '?rows=0' : ''}`, {
    signal,
    onEvent: (name, data) => {
      if (name === 'frame') handlers.onFrame(data as ConnectionsFrame)
    },
    onError: handlers.onError,
    onClose: handlers.onClose,
  })
}

export async function traceConnection(row: ConnectionRow, signal: AbortSignal) {
  const payload = {
    host: row.host,
    destination_ip: row.destination_ip,
    rule: row.rule,
    start: row.start,
    exit: row.chains.at(-1) ?? '',
  }
  const response = await apiService.post<BasicResponse<TraceEvidence>>(
    '/runtime/connections/trace',
    payload,
    { signal },
  )
  return response.data.data
}
