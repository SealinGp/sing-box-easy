import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { Inbound } from '../../shared/config/inbound'

export class InboundService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getInbounds(): Promise<BasicResponse<{ inbounds: Inbound[] }>> {
    const response = await this.api.get<BasicResponse<{ inbounds: Inbound[] }>>('/inbounds')
    return response.data
  }

  async addInbound(inbound: Inbound): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string; tag: string }>>(
      '/inbounds',
      inbound,
    )
    return response.data
  }

  async getInboundByTag(tag: string): Promise<BasicResponse<Inbound>> {
    const response = await this.api.get<BasicResponse<Inbound>>(
      `/inbounds/${encodeURIComponent(tag)}`,
    )
    return response.data
  }

  async updateInbound(
    tag: string,
    inbound: Inbound,
  ): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string; tag: string }>>(
      `/inbounds/${encodeURIComponent(tag)}`,
      inbound,
    )
    return response.data
  }

  async deleteInbound(tag: string): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.delete<BasicResponse<{ message: string; tag: string }>>(
      `/inbounds/${encodeURIComponent(tag)}`,
    )
    return response.data
  }
}

export const inboundService = new InboundService(apiService)
