import type { ApiService } from './api'
import type { AppSettings, BasicResponse, UpdateSettingsResult } from '../types/api'

export class SettingsService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getDeviceLabels(): Promise<BasicResponse<Record<string, string>>> {
    return (await this.api.get<BasicResponse<Record<string, string>>>('/settings/device-labels'))
      .data
  }

  async setDeviceLabel(
    ip: string,
    name: string,
  ): Promise<BasicResponse<{ ip: string; name: string }>> {
    return (
      await this.api.put<BasicResponse<{ ip: string; name: string }>>('/settings/device-labels', {
        ip,
        name,
      })
    ).data
  }

  async getSettings(): Promise<BasicResponse<AppSettings>> {
    const response = await this.api.get<BasicResponse<AppSettings>>('/settings')
    return response.data
  }

  async updateSettings(payload: {
    config_versions_keep?: number
    /** Empty string clears the override and falls back to app.yml. */
    github_oauth_client_id?: string
  }): Promise<BasicResponse<UpdateSettingsResult>> {
    const response = await this.api.put<BasicResponse<UpdateSettingsResult>>('/settings', payload)
    return response.data
  }
}
