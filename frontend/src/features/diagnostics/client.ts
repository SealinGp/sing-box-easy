import type { RouteProbeRequest, RouteProbeResult } from './routeprobe'
import type { DnsProbeRequest, DnsProbeResult } from './dnsprobe'
import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { DualStackRequest, DualStackResult } from './dualstack'
import { openStream } from '../../shared/runtime/stream'

export class DiagnosticsService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  /**
   * Runs the probe in one call.
   *
   * The explicit timeout is not decoration. The shared axios default is 30s,
   * but this endpoint dials up to 10 domains over 2 families serially, each
   * bounded by the server's own per-dial ceiling — so a list of unreachable
   * addresses would be aborted by the browser and reported as failed while
   * the server was still completing it.
   */
  async probe(request: DualStackRequest): Promise<DualStackResult> {
    const response = await this.api.post<BasicResponse<DualStackResult>>(
      '/diagnostics/dual-stack',
      request,
      { timeout: 6 * 60 * 1000 },
    )
    return response.data.data
  }

  /**
   * The same probe, reported phase by phase.
   *
   * Worth the extra call site because the phases carry wildly different
   * latencies: the config read is instant, each resolve is one round trip,
   * and the traffic phase is a dial plus connection-table polls per address.
   * Unary, that is one silent multi-second wait.
   *
   * Aborting the signal cancels the probe server-side, which matters more
   * here than for the DNS probe: the remaining work opens real connections.
   */
  async probeStream(
    request: DualStackRequest,
    onStage: (stage: string, partial: DualStackResult) => void,
    signal: AbortSignal,
  ): Promise<DualStackResult | null> {
    let final: DualStackResult | null = null
    let failure: Error | null = null

    await openStream('/diagnostics/dual-stack/stream', {
      body: request,
      signal,
      onEvent: (name, data) => {
        const partial = data as DualStackResult
        if (name === 'done') final = partial
        else onStage(name, partial)
      },
      onError: (err) => {
        failure = err
      },
    })

    if (failure) throw failure
    return final
  }
  /**
   * Resolves a domain through sing-box and explains which rule handled it.
   *
   * POST because it performs live DNS queries; `compare_servers` additionally
   * queries every reachable configured upstream.
   */
  async probeDns(request: DnsProbeRequest, signal?: AbortSignal): Promise<DnsProbeResult> {
    const response = await this.api.post<BasicResponse<DnsProbeResult>>('/dns/probe', request, {
      signal,
    })
    return response.data.data
  }

  /**
   * The same probe, reported phase by phase.
   *
   * Worth the extra call site because the phases carry real latency — a live
   * query over the Clash API, a fixed 250ms log settle, and (with
   * compare_servers) one query to every configured resolver. Unary, that is one
   * silent wait; streamed, the rule ladder is on screen before the live query
   * returns.
   *
   * `onStage` receives partial results; the promise resolves with the complete
   * one. Aborting the signal cancels the probe server-side, which matters most
   * for compare_servers: its remaining work is real traffic to every upstream.
   */
  async streamDnsProbe(
    request: DnsProbeRequest,
    onStage: (stage: string, partial: DnsProbeResult) => void,
    signal: AbortSignal,
  ): Promise<DnsProbeResult | null> {
    let final: DnsProbeResult | null = null
    let failure: Error | null = null

    await openStream('/dns/probe/stream', {
      body: request,
      signal,
      onEvent: (name, data) => {
        const partial = data as DnsProbeResult
        if (name === 'done') final = partial
        else onStage(name, partial)
      },
      onError: (err) => {
        failure = err
      },
    })

    if (failure) throw failure
    return final
  }
  /**
   * Predicts where a destination would be routed, without sending any traffic.
   *
   * POST rather than GET: the server may ask the running sing-box to resolve
   * the name, so the call has a side effect on the resolver cache.
   */
  async probeRoute(request: RouteProbeRequest, signal?: AbortSignal): Promise<RouteProbeResult> {
    const response = await this.api.post<BasicResponse<RouteProbeResult>>('/route/probe', request, {
      signal,
    })
    return response.data.data
  }
}

export const diagnosticsService = new DiagnosticsService(apiService)
