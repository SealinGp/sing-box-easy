import { apiService } from '../runtime/http'
import type { BasicResponse } from '../runtime/envelope'
import type { CoreInfo } from './coreInfo'

export async function getCoreInfo(evidence = false): Promise<BasicResponse<CoreInfo>> {
  const response = await apiService.get<BasicResponse<CoreInfo>>(
    evidence ? '/core?evidence=1' : '/core',
  )
  return response.data
}
