import { ensureDeployment, useDeployment } from './useDeployment'
import { userService } from '../features/account/client'

export async function canManageDNS() {
  await ensureDeployment()
  return !useDeployment().authEnabled.value || (await userService.getMe()).role === 'admin'
}
