import type { ServiceLogs } from './model'
import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { LogConfig } from '../../shared/config/document'

export class LogService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  // Fetch recent logs. Pass the cursor returned by the previous call to fetch
  // only newer lines (incremental polling for the live viewer).
  async getServiceLogs(lines = 300, cursor = ''): Promise<BasicResponse<ServiceLogs>> {
    const params = new URLSearchParams({ lines: String(lines) })
    if (cursor) params.set('cursor', cursor)
    const response = await this.api.get<BasicResponse<ServiceLogs>>(
      `/service/logs?${params.toString()}`,
    )
    return response.data
  }

  /**
   * The panel's own recent log lines.
   *
   * Same response shape as getServiceLogs, deliberately — see ServiceLogs.
   * There is no cursor parameter because a ring buffer has no resumable
   * position; the client re-reads the window instead, which is what an empty
   * cursor already means to it.
   */
  async getAppLogs(lines = 300): Promise<BasicResponse<ServiceLogs>> {
    const response = await this.api.get<BasicResponse<ServiceLogs>>(`/system/logs?lines=${lines}`)
    return response.data
  }

  async getLog(): Promise<BasicResponse<LogConfig>> {
    const response = await this.api.get<BasicResponse<LogConfig>>('/log')
    return response.data
  }

  async updateLog(log: LogConfig): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string }>>('/log', log)
    return response.data
  }
}

export const logService = new LogService(apiService)
