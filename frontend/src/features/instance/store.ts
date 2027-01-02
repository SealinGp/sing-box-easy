import { defineStore } from 'pinia'
import { ref, shallowRef, computed } from 'vue'
import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
export const roles = ['gateway', 'client', 'relay', 'exit', 'tunnel', 'server'] as const
export type Role = (typeof roles)[number]
interface Profile {
  name: string
  roles: Role[] | null
}
export interface Hop {
  kind: 'inbound' | 'outbound' | 'endpoint' | 'unknown'
  tag: string
  type: string
  port?: number
  target?: string
  count?: number
}
export interface Path {
  steps: Hop[]
  rule: number
  conditional: boolean
}
interface Identity {
  host: string
  platform: string
  profile: Profile
  roles: Role[] | null
  evidence: { role: Role; from: string; via: string }[] | null
  forwarding: boolean
  unavailable?: boolean
  summary?: Path
}
interface Topology extends Identity {
  paths: Path[] | null
  truncated?: boolean
}
export const useInstance = defineStore('instance', () => {
  const info = shallowRef<Identity>()
  const graph = shallowRef<Topology>()
  const error = ref('')
  const name = computed(
    () => info.value?.profile.name || info.value?.host || window.location.hostname,
  )
  const auto = computed(() => info.value?.roles ?? [])
  const chosen = computed(() => info.value?.profile.roles ?? [])
  const effective = computed(() => (chosen.value.length ? chosen.value : auto.value))
  const mismatch = computed(
    () =>
      chosen.value.length > 0 &&
      roles.some((r) => auto.value.includes(r) !== chosen.value.includes(r)),
  )
  let generation = 0
  async function load(detail = false) {
    detail ||= !!graph.value
    const key = ++generation
    try {
      const url = '/system/instance' + (detail ? '/topology' : '')
      const { data } = await apiService.get<BasicResponse<Topology>>(url)
      if (key !== generation) return
      info.value = data.data
      if (detail) graph.value = data.data
      error.value = ''
    } catch (e) {
      if (key === generation) error.value = String(e)
    }
  }
  async function save(profile: Profile) {
    await apiService.put('/settings/instance', profile)
    await load(true)
  }
  function reset() {
    generation++
    info.value = graph.value = undefined
    error.value = ''
  }
  return { info, graph, name, error, auto, effective, chosen, mismatch, save, load, reset }
})
