import { session } from '../app/session'
import { apiService } from './api'
import { ConfigService } from './config'
import { DashboardService } from './dashboard'
import { DNSService } from './dns'
import { DiagnosticsService } from './diagnostics'
import { ExperimentalService } from './experimental'
import { InboundService } from './inbound'
import { LogService } from './log'
import { NodeRulesService } from './noderules'
import { NodesService } from './nodes'
import { OutboundService } from './outbound'
import { RouteService } from './route'
import { ServiceControlService } from './service'
import { SettingsService } from './settings'
import { GitHubAuthService } from './githubauth'
import { RuntimeService } from './runtime'
import { SubProbeService } from './subprobe'
import { SubscriptionService } from './subscription'
import { SystemService } from './system'
import { TemplateService } from './template'
import { UserService } from './user'
import { VersionService } from './version'

// Export all service classes
export { ApiService } from './api'
export { ConfigService } from './config'
export { DashboardService } from './dashboard'
export { DNSService } from './dns'
export { DiagnosticsService } from './diagnostics'
export { ExperimentalService } from './experimental'
export { InboundService } from './inbound'
export { LogService } from './log'
export { NodeRulesService } from './noderules'
export { NodesService } from './nodes'
export { OutboundService } from './outbound'
export { RouteService } from './route'
export { ServiceControlService } from './service'
export { SettingsService } from './settings'
export { GitHubAuthService } from './githubauth'
export { RuntimeService } from './runtime'
export { SubProbeService } from './subprobe'
export { SubscriptionService } from './subscription'
export { SystemService } from './system'
export { TemplateService } from './template'
export { UserService } from './user'
export { VersionService } from './version'

// Create singleton instances
export const configService = new ConfigService(apiService)
export const dashboardService = new DashboardService(apiService)
export const dnsService = new DNSService(apiService)
export const diagnosticsService = new DiagnosticsService(apiService)
export const experimentalService = new ExperimentalService(apiService)
export const inboundService = new InboundService(apiService)
export const logService = new LogService(apiService)
export const nodeRulesService = new NodeRulesService(apiService)
export const nodesService = new NodesService(apiService)
export const outboundService = new OutboundService(apiService)
export const routeService = new RouteService(apiService)
export const runtimeService = new RuntimeService(apiService)
export const serviceControlService = new ServiceControlService(apiService)
export const settingsService = new SettingsService(apiService)
export const githubAuthService = new GitHubAuthService(apiService)
export const subProbeService = new SubProbeService(apiService)
export const subscriptionService = new SubscriptionService(apiService)
export const systemService = new SystemService(apiService)
export const templateService = new TemplateService(apiService)
export const userService = new UserService(apiService, session)
export const versionService = new VersionService(apiService)

// Re-export the base API service
export { apiService }
