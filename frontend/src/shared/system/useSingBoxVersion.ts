import { computed, readonly } from 'vue'
import { coreProfile } from '../config/coreProfile'

// Inventory retirement gates and feature controls must use the same installed binary.
export function useSingBoxVersion() {
  void coreProfile.ensure()
  const singBoxVersion = computed(() => {
    const reported = coreProfile.info.value?.version
    return reported && reported !== 'unknown' ? reported : undefined
  })
  return {
    singBoxVersion,
    loaded: readonly(coreProfile.loaded),
    ensureVersion: coreProfile.ensure,
  }
}
