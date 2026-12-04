import { apiService } from '../runtime/http'
import type { BasicResponse } from '../runtime/envelope'
import type { CoreInfo } from './coreInfo'

export async function getCoreInfo(): Promise<BasicResponse<CoreInfo>> {
  const response = await apiService.get<BasicResponse<CoreInfo>>('/core')
  return response.data
}
