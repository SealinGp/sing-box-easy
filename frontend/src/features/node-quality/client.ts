import { apiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { NodeDelaySample } from '../../shared/nodeDelay'
import { DEFAULT_NODE_QUALITY, type NodeQualityRules } from './rules'

type QualitySettings = { node_quality: NodeQualityRules }

export const nodeQualityClient = {
  async getRules() {
    const { data } = await apiService.get<BasicResponse<Partial<QualitySettings>>>('/settings')
    return data.data.node_quality ?? { ...DEFAULT_NODE_QUALITY }
  },
  async saveRules(rules: NodeQualityRules) {
    const { data } = await apiService.put<BasicResponse<QualitySettings>>('/settings', {
      node_quality: rules,
    })
    return data.data.node_quality
  },
  async getNodeHistory(name: string) {
    const { data } = await apiService.get<BasicResponse<{ points: NodeDelaySample[] }>>(
      `/runtime/proxies/history?name=${encodeURIComponent(name)}`,
    )
    return data
  },
}
