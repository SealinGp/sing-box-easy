import { activation } from '../shared/config/activation'
import { coreProfile } from '../shared/config/coreProfile'
import { reportConfigProblem } from './useConfigProblem'
import { installTransportPolicy } from '../shared/runtime/policy'
import { session } from './session'

export function installAppTransport() {
  installTransportPolicy({
    getToken: session.getToken,
    onUnauthorized: session.onUnauthorized,
    onMutation(url) {
      if (/^\/(users?|auth|runtime|diagnostics|login|logout)(\/|$)/.test(url)) return
      if (/\/(probe|validate|plan|test|preview|impact)(\/|$)/.test(url)) return
      coreProfile.schedule()
      activation.schedule()
    },
    onConfigProblem: reportConfigProblem,
  })
}
