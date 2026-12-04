import type { ApiService } from './api'
import type { BasicResponse } from '../types/api'
import type { NodeDelaySample } from '../shared/nodeDelay'
import type { AutoSelectionStatus, GroupDelays, NodeDelay, RuntimeProxies } from '../types/runtime'

/**
 * A group test dials every member with its own 5s deadline, ten at a time, so
 * a large group with many dead nodes outlasts the shared 30s axios default
 * (the server's own ceiling is 90s). Without this the browser would abort a
 * test the server went on to finish.
 */
const GROUP_TEST_TIMEOUT_MS = 100_000

/**
 * The running sing-box: groups, latency tests, node switching, connections.
 *
 * Outbound tags travel in write request bodies or encoded read queries, never
 * path segments — tags can contain spaces, emoji, "|" and "/".
 */
export class RuntimeService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getProxies(): Promise<BasicResponse<RuntimeProxies>> {
    const response = await this.api.get<BasicResponse<RuntimeProxies>>('/runtime/proxies')
    return response.data
  }

  async getNodeHistory(name: string): Promise<BasicResponse<{ points: NodeDelaySample[] }>> {
    const response = await this.api.get<BasicResponse<{ points: NodeDelaySample[] }>>(
      `/runtime/proxies/history?name=${encodeURIComponent(name)}`,
    )
    return response.data
  }

  async setAutoSelection(
    group: string,
    enabled: boolean,
    interval_seconds: number,
  ): Promise<BasicResponse<AutoSelectionStatus>> {
    const response = await this.api.put<BasicResponse<AutoSelectionStatus>>(
      '/runtime/proxies/auto-selection',
      { group, enabled, interval_seconds },
    )
    return response.data
  }

  /** Switches a selector in the running process. Admin-only. */
  async select(group: string, name: string): Promise<BasicResponse<unknown>> {
    const response = await this.api.put<BasicResponse<unknown>>('/runtime/proxies/selection', {
      group,
      name,
    })
    return response.data
  }

  async testNode(name: string): Promise<BasicResponse<NodeDelay>> {
    const response = await this.api.post<BasicResponse<NodeDelay>>('/runtime/proxies/delay', {
      name,
    })
    return response.data
  }

  async testGroup(name: string): Promise<BasicResponse<GroupDelays>> {
    const response = await this.api.post<BasicResponse<GroupDelays>>(
      '/runtime/proxies/group-delay',
      { name },
      {
        timeout: GROUP_TEST_TIMEOUT_MS,
      },
    )
    return response.data
  }
}
