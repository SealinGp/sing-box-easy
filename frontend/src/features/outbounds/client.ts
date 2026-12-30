import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { EndpointRef } from '../../shared/config/endpoint'
import type { Outbound } from '../../shared/config/outbound'

/** GET /outbounds. `endpoints` is absent on a server that predates it. */
export interface OutboundsListing {
  outbounds: Outbound[]
  managed_tags?: string[]
  endpoints?: EndpointRef[]
}

export class OutboundService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  /**
   * `managed_tags` lists the outbounds the node-rules engine owns and rebuilds
   * in place. Editing one through the form is discarded on the next apply, so
   * the UI warns instead of letting the work be lost.
   *
   * `endpoints` lists the top-level endpoints (wireguard, …): not outbounds,
   * but valid wherever an outbound tag is — a route rule's `outbound`, a detour.
   */
  async getOutbounds(): Promise<BasicResponse<OutboundsListing>> {
    const response = await this.api.get<BasicResponse<OutboundsListing>>('/outbounds')
    return response.data
  }

  async addOutbound(outbound: Outbound): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string; tag: string }>>(
      '/outbounds',
      outbound,
    )
    return response.data
  }

  async addOutboundsBatch(outbounds: Outbound[]): Promise<
    BasicResponse<{
      total: number
      added: number
      skipped: number
      results: Array<{ tag: string; added: boolean; reason?: string }>
    }>
  > {
    const response = await this.api.post<
      BasicResponse<{
        total: number
        added: number
        skipped: number
        results: Array<{ tag: string; added: boolean; reason?: string }>
      }>
    >('/outbounds/batch', { outbounds })
    return response.data
  }

  async getOutboundGroups(): Promise<BasicResponse<{ groups: Outbound[] }>> {
    const response = await this.api.get<BasicResponse<{ groups: Outbound[] }>>('/outbounds/groups')
    return response.data
  }

  async getOutboundByTag(tag: string): Promise<BasicResponse<Outbound>> {
    const response = await this.api.get<BasicResponse<Outbound>>(
      `/outbounds/${encodeURIComponent(tag)}`,
    )
    return response.data
  }

  async updateOutbound(
    tag: string,
    outbound: Outbound,
  ): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string; tag: string }>>(
      `/outbounds/${encodeURIComponent(tag)}`,
      outbound,
    )
    return response.data
  }

  async deleteOutbound(tag: string): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.delete<BasicResponse<{ message: string; tag: string }>>(
      `/outbounds/${encodeURIComponent(tag)}`,
    )
    return response.data
  }

  async deleteOutboundsBatch(tags: string[]): Promise<
    BasicResponse<{
      message: string
      deleted_count: number
    }>
  > {
    const response = await this.api.delete<
      BasicResponse<{
        message: string
        deleted_count: number
      }>
    >('/outbounds/batch', { tags })
    return response.data
  }

  async updateOutboundMembers(
    tag: string,
    members: string[],
  ): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string; tag: string }>>(
      `/outbounds/${encodeURIComponent(tag)}/members`,
      { members },
    )
    return response.data
  }
}

export const outboundService = new OutboundService(apiService)
