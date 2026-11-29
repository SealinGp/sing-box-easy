import { onMounted, ref } from 'vue'
import { trafficPolicyService, type ManagedPolicy } from '../services/trafficPolicy'

// Ownership is loaded once per visit; sorting a draft only recomputes its rows.
export function useRuleOwnership() {
  const policies = ref<ManagedPolicy[]>([])
  const ready = ref(false),
    error = ref('')
  async function refreshOwners() {
    ready.value = false
    error.value = ''
    try {
      const snapshot = await trafficPolicyService.list()
      policies.value = snapshot.policies
      ready.value = true
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e)
    }
  }
  onMounted(refreshOwners)
  return { policies, ready, error, refreshOwners }
}
