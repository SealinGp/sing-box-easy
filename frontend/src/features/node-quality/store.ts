import { defineStore } from 'pinia'
import { ref } from 'vue'
import { nodeQualityClient } from './client'
import { DEFAULT_NODE_QUALITY, type NodeQualityRules } from './rules'

export const useNodeQualityStore = defineStore('nodeQuality', () => {
  const rules = ref<NodeQualityRules>({ ...DEFAULT_NODE_QUALITY })
  const ready = ref(false)
  const failed = ref(false)
  async function load() {
    failed.value = false
    try {
      rules.value = await nodeQualityClient.getRules()
      ready.value = true
    } catch {
      ready.value = false
      failed.value = true
    }
  }
  async function save(value: NodeQualityRules) {
    rules.value = await nodeQualityClient.saveRules(value)
    ready.value = true
    failed.value = false
  }
  return { rules, ready, failed, load, save }
})
