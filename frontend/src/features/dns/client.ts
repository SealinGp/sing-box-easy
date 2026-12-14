import { apiService, type ApiService } from '../../shared/runtime/http'
import type { BasicResponse } from '../../shared/runtime/envelope'
import type {
  DNSOptions as DNS,
  DNSServerOptions as DNSServer,
  DNSRule,
} from '../../shared/config/dns'

import type { VerificationRow } from './internal/verification'
export class DNSService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
  }

  async verify(domain: string) {
    return (await this.api.post<BasicResponse<VerificationRow[]>>('/dns/verify', { domain })).data
      .data
  }
  async flushCache(target: 'core' | 'dnsmasq') {
    await this.api.post<BasicResponse<boolean>>('/dns/cache/' + target + '/flush')
  }
  async getDNS(): Promise<BasicResponse<DNS>> {
    const response = await this.api.get<BasicResponse<DNS>>('/dns')
    return response.data
  }

  async updateDNS(
    dns: DNS,
    resolverFallback?: string,
  ): Promise<BasicResponse<{ message: string }>> {
    const path = resolverFallback
      ? '/dns?resolver_fallback=' + encodeURIComponent(resolverFallback)
      : '/dns'
    const response = await this.api.put<BasicResponse<{ message: string }>>(path, dns)
    return response.data
  }

  async getDNSServers(): Promise<BasicResponse<{ servers: DNSServer[] }>> {
    const response = await this.api.get<BasicResponse<{ servers: DNSServer[] }>>('/dns/servers')
    return response.data
  }

  async addDNSServer(server: DNSServer): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string; tag: string }>>(
      '/dns/servers',
      server,
    )
    return response.data
  }

  async getDNSServerByTag(tag: string): Promise<BasicResponse<DNSServer>> {
    const response = await this.api.get<BasicResponse<DNSServer>>(`/dns/servers/${tag}`)
    return response.data
  }

  async updateDNSServer(
    tag: string,
    server: DNSServer,
  ): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string; tag: string }>>(
      `/dns/servers/${tag}`,
      server,
    )
    return response.data
  }

  async deleteDNSServer(tag: string): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.delete<BasicResponse<{ message: string; tag: string }>>(
      `/dns/servers/${tag}`,
    )
    return response.data
  }

  async getDNSHosts(): Promise<BasicResponse<{ hosts: Record<string, string | string[]> }>> {
    const response =
      await this.api.get<BasicResponse<{ hosts: Record<string, string | string[]> }>>('/dns/hosts')
    return response.data
  }

  async updateDNSHosts(
    hosts: Record<string, string | string[]>,
  ): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string }>>('/dns/hosts', hosts)
    return response.data
  }

  async getDNSRules(): Promise<BasicResponse<{ rules: DNSRule[]; revision?: string }>> {
    const response =
      await this.api.get<BasicResponse<{ rules: DNSRule[]; revision?: string }>>('/dns/rules')
    return response.data
  }

  async addDNSRule(rule: DNSRule): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string }>>('/dns/rules', rule)
    return response.data
  }

  /**
   * Appends several rules in ONE config write.
   *
   * Used for the parallel-resolution group, whose evaluate/respond rules only
   * work as a complete ordered set — sing-box fails a query outright when a
   * `respond` is reached with no preceding `evaluate` for its tag. Adding them
   * with repeated single POSTs would pass through states that are not slower
   * versions of the target but broken ones.
   */
  async addDNSRulesBatch(
    rules: Record<string, unknown>[],
  ): Promise<BasicResponse<{ message: string; added: number }>> {
    const response = await this.api.post<BasicResponse<{ message: string; added: number }>>(
      '/dns/rules/batch',
      { rules },
    )
    return response.data
  }

  // `order` is a permutation of the CURRENT indices, in the order the rules
  // should end up in. The rule bodies never leave the server — which matters
  // here because a DNS rule is polymorphic, and re-uploading one would mean
  // reproducing sing-box's own decode.
  async reorderDNSRules(
    order: number[],
    revision?: string,
  ): Promise<BasicResponse<{ message: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string }>>(
      '/dns/rules',
      { order },
      revision ? { headers: { 'If-Match': revision } } : undefined,
    )
    return response.data
  }

  async updateDNSRule(
    index: number,
    rule: DNSRule,
    revision?: string,
  ): Promise<BasicResponse<{ message: string; index: number }>> {
    const response = await this.api.put<BasicResponse<{ message: string; index: number }>>(
      `/dns/rules/${index}`,
      rule,
      revision ? { headers: { 'If-Match': revision } } : undefined,
    )
    return response.data
  }

  async deleteDNSRule(
    index: number,
    revision?: string,
  ): Promise<BasicResponse<{ message: string; index: number }>> {
    const response = await this.api.delete<BasicResponse<{ message: string; index: number }>>(
      `/dns/rules/${index}`,
      undefined,
      revision ? { headers: { 'If-Match': revision } } : undefined,
    )
    return response.data
  }

  async getDNSRuleSets(): Promise<BasicResponse<{ rule_sets: any[] }>> {
    const response = await this.api.get<BasicResponse<{ rule_sets: any[] }>>('/dns/rule-sets')
    return response.data
  }

  async addDNSRuleSet(ruleSet: any): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.post<BasicResponse<{ message: string; tag: string }>>(
      '/dns/rule-sets',
      ruleSet,
    )
    return response.data
  }

  async updateDNSRuleSet(
    tag: string,
    ruleSet: any,
  ): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.put<BasicResponse<{ message: string; tag: string }>>(
      `/dns/rule-sets/${tag}`,
      ruleSet,
    )
    return response.data
  }

  async deleteDNSRuleSet(tag: string): Promise<BasicResponse<{ message: string; tag: string }>> {
    const response = await this.api.delete<BasicResponse<{ message: string; tag: string }>>(
      `/dns/rule-sets/${tag}`,
    )
    return response.data
  }
}

export const dnsService = new DNSService(apiService)
