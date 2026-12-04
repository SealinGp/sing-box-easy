import { apiService, type ApiService } from '../../shared/runtime/http'
import type { AppSettings, UpdateSettingsResult } from './model'
import type { BasicResponse } from '../../shared/runtime/envelope'

export class SettingsService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getSettings(): Promise<BasicResponse<AppSettings>> {
    const response = await this.api.get<BasicResponse<AppSettings>>('/settings')
    return response.data
  }

  async updateSettings(payload: {
    config_versions_keep?: number
  }): Promise<BasicResponse<UpdateSettingsResult>> {
    const response = await this.api.put<BasicResponse<UpdateSettingsResult>>('/settings', payload)
    return response.data
  }
}

export const settingsService = new SettingsService(apiService)
