import type { RuleOwnership } from '../../shared/config/rules/ownership'
import { ruleRows } from './policyRuleRows'
import { onMounted, ref } from 'vue'
import { trafficPolicyService, type ManagedPolicy } from './client'

// Ownership is loaded once per visit; sorting a draft only recomputes its rows.
export function useRuleOwnership(): RuleOwnership {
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
  return {
    ready,
    error,
    refreshOwners,
    rowsFor: (rules, section) => ruleRows(rules, policies.value, section),
  }
}
