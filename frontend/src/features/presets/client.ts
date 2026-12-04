import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type { RuleSet } from '../../shared/config/routeConfig'

export class TemplateService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async getDefaultRuleSets(): Promise<BasicResponse<{ rule_sets: RuleSet[] }>> {
    const response =
      await this.api.get<BasicResponse<{ rule_sets: RuleSet[] }>>('/templates/rule-sets')
    return response.data
  }
}

export const templateService = new TemplateService(apiService)
