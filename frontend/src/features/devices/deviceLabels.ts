import { defineStore } from 'pinia'
import { ref } from 'vue'
import { deviceLabelsClient } from './client'

export const useDeviceLabelsStore = defineStore('deviceLabels', () => {
  const labels = ref<Record<string, string>>({})
  let revision = 0
  const written = new Map<string, number>()
  async function load() {
    const requested = revision
    const result = await deviceLabelsClient.getDeviceLabels()
    const merged = { ...result.data }
    for (const [ip, version] of written) {
      if (version > requested) merged[ip] = labels.value[ip] ?? ''
    }
    labels.value = merged
  }
  async function save(ip: string, name: string) {
    const result = await deviceLabelsClient.setDeviceLabel(ip, name)
    revision++
    written.set(ip, revision)
    written.set(result.data.ip, revision)
    labels.value = { ...labels.value, [ip]: result.data.name, [result.data.ip]: result.data.name }
  }
  return { labels, load, save }
})
