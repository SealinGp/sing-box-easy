import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'

export const deviceLabelsClient = {
  async getDeviceLabels(): Promise<BasicResponse<Record<string, string>>> {
    return (await apiService.get<BasicResponse<Record<string, string>>>('/settings/device-labels'))
      .data
  },

  async setDeviceLabel(
    ip: string,
    name: string,
  ): Promise<BasicResponse<{ ip: string; name: string }>> {
    return (
      await apiService.put<BasicResponse<{ ip: string; name: string }>>('/settings/device-labels', {
        ip,
        name,
      })
    ).data
  },
}
