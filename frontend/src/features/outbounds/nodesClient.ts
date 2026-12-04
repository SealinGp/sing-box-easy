import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { Outbound } from '../../shared/config/outbound'

export class NodesService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async parseNodes(
    subscription: string,
  ): Promise<BasicResponse<{ message: string; node_count: number; nodes: Outbound[] }>> {
    const response = await this.api.post<
      BasicResponse<{ message: string; node_count: number; nodes: Outbound[] }>
    >('/nodes/parse', {
      subscription: subscription,
    })
    return response.data
  }
}

export const nodesService = new NodesService(apiService)
