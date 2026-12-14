import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { ConfigVersion } from './versions'
import type { SingBoxConfig } from '../../shared/config/document'

export class ConfigService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getConfig(): Promise<BasicResponse<SingBoxConfig> & { revision?: string }> {
    const response = await this.api.get<BasicResponse<SingBoxConfig>>('/config')
    return { ...response.data, revision: String(response.headers?.['x-config-revision'] ?? '') }
  }

  async validateConfig(config: SingBoxConfig): Promise<BasicResponse<any>> {
    const response = await this.api.post<BasicResponse<any>>('/config/validate', config)
    return response.data
  }

  async getBackupConfig(): Promise<BasicResponse<SingBoxConfig>> {
    const response = await this.api.get<BasicResponse<SingBoxConfig>>('/config/backup')
    return response.data
  }

  async rollbackConfig(): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>('/config/rollback')
    return response.data
  }

  async updateConfig(
    config: SingBoxConfig,
    managedRevision?: string,
  ): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string }>>(
      '/config',
      config,
      managedRevision ? { headers: { 'X-Managed-Revision': managedRevision } } : undefined,
    )
    return response.data
  }

  // Alias for updateConfig for backwards compatibility
  async saveConfig(
    config: SingBoxConfig,
    managedRevision?: string,
  ): Promise<BasicResponse<{ message: string }>> {
    return this.updateConfig(config, managedRevision)
  }

  // --- Config version history ---

  async listVersions(): Promise<BasicResponse<{ versions: ConfigVersion[] }>> {
    const response =
      await this.api.get<BasicResponse<{ versions: ConfigVersion[] }>>('/config/versions')
    return response.data
  }

  async getVersion(id: number): Promise<BasicResponse<SingBoxConfig>> {
    const response = await this.api.get<BasicResponse<SingBoxConfig>>(`/config/versions/${id}`)
    return response.data
  }

  async rollbackToVersion(id: number): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>(
      `/config/versions/${id}/rollback`,
    )
    return response.data
  }

  async deleteVersion(id: number): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.delete<BasicResponse<{ message: string }>>(
      `/config/versions/${id}`,
    )
    return response.data
  }

  async deleteVersionsBatch(
    ids: number[],
  ): Promise<BasicResponse<{ message: string; deleted_count: number }>> {
    const response = await this.api.delete<
      BasicResponse<{ message: string; deleted_count: number }>
    >('/config/versions/batch', { ids })
    return response.data
  }
}

export const configService = new ConfigService(apiService)
