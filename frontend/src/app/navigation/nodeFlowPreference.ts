import { ref } from 'vue'

const key = 'sbe-node-flow-collapsed'

// All four workspaces share one choice, including when storage is unavailable.
// Until the first explicit choice, follow the current layout across rotations.
export function createNodeFlowPreference(
  storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => window.localStorage,
) {
  const preference = ref<boolean>()
  try {
    const saved = storage().getItem(key)
    if (saved === '0' || saved === '1') preference.value = saved === '1'
  } catch {
    // Storage may be blocked.
  }

  function setCollapsed(value: boolean) {
    preference.value = value
    try {
      storage().setItem(key, value ? '1' : '0')
    } catch {
      // Retain this session's choice.
    }
  }

  return { isCollapsed: (phone: boolean) => preference.value ?? phone, setCollapsed }
}
