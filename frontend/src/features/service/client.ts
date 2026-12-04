import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { InstallTask } from '../../shared/system/tasks'
import type { ServiceStatus } from './status'

export class ServiceControlService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getServiceStatus(): Promise<BasicResponse<ServiceStatus>> {
    const response = await this.api.get<BasicResponse<ServiceStatus>>('/service/status')
    return response.data
  }

  async startService(): Promise<BasicResponse<any>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>('/service/start')
    return response.data
  }

  async stopService(): Promise<BasicResponse<any>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>('/service/stop')
    return response.data
  }

  async restartService(): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>('/service/restart')
    return response.data
  }

  async installSingBox(
    version?: string,
    beta?: boolean,
  ): Promise<BasicResponse<{ task_id: string; message: string }>> {
    const response = await this.api.post<BasicResponse<{ task_id: string; message: string }>>(
      '/install',
      {
        version,
        beta,
      },
    )
    return response.data
  }

  async getInstallTask(taskId: string): Promise<BasicResponse<InstallTask>> {
    const response = await this.api.get<BasicResponse<InstallTask>>(`/install/task/${taskId}`)
    return response.data
  }

  async getInstallStatus(): Promise<
    BasicResponse<{ installed: boolean; version: string; message: string }>
  > {
    const response =
      await this.api.get<BasicResponse<{ installed: boolean; version: string; message: string }>>(
        '/install/status',
      )
    return response.data
  }

  async updateSingBox(
    version?: string,
    beta?: boolean,
  ): Promise<BasicResponse<{ task_id: string; message: string }>> {
    const response = await this.api.post<BasicResponse<{ task_id: string; message: string }>>(
      '/update',
      {
        version,
        beta,
      },
    )
    return response.data
  }
}

export const serviceControlService = new ServiceControlService(apiService)
