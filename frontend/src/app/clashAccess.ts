import { ref } from 'vue'
import { experimentalService } from '../features/experimental/client'
import type { ClashAPI } from '../shared/config/document'

// Only the availability flag is shared with navigation, never the secret.
export const clashEnabled = ref<boolean>()
let generation = 0
export async function readClash(): Promise<ClashAPI> {
  const current = ++generation
  try {
    const { data } = await experimentalService.getClashAPI()
    if (current === generation) clashEnabled.value = !!data?.external_controller?.trim()
    return data ?? {}
  } catch (error) {
    if (current === generation) clashEnabled.value = undefined
    throw error
  }
}
