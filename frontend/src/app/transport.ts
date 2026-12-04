import { reportConfigProblem } from '../composables/useConfigProblem'
import { installTransportPolicy } from '../shared/runtime/policy'
import { session } from './session'

export function installAppTransport() {
  installTransportPolicy({
    getToken: session.getToken,
    onUnauthorized: session.onUnauthorized,
    onConfigProblem: reportConfigProblem,
  })
}
