package apiv1

import (
	"github.com/cloudwego/hertz/pkg/app/server"
)

// RegisterRoutes registers the API on every prefix in apiPrefixes.
//
// Declared once and mirrored, rather than written per prefix. A previous,
// partial migration hand-copied five endpoints onto /api/v1 and left the other
// 143 behind, so the two prefixes disagreed about what the API contained —
// exactly the drift a single declaration makes impossible.
func RegisterRoutes(h *server.Hertz, handler *Handler) {
	v1 := newMirror(h)

	// Public APIs
	v1.POST("/user/login", handler.Login)
	v1.GET("/auth/status", handler.GetAuthStatus)

	// Authenticated APIs Group
	auth := v1.with(AuthMiddleware(handler.userManager, handler.authEnabled))
	auth.POST("/user/logout", handler.Logout)
	auth.GET("/user/me", handler.GetMe)
	auth.GET("/user/me/preferences", handler.GetPreferences)
	auth.PUT("/user/me/preferences", handler.UpdatePreferences)
	auth.PUT("/users/:id", handler.UpdateUser) // Handled inside to allow self-update

	// Admin-only APIs Group
	admin := v1.with(AuthMiddleware(handler.userManager, handler.authEnabled), RequireAdmin())
	admin.GET("/users", handler.ListUsers)
	admin.POST("/users", handler.CreateUser)
	admin.DELETE("/users/:id", handler.DeleteUser)

	auth.GET("/traffic-policies", handler.GetTrafficPolicies)
	auth.POST("/traffic-policies/plan", handler.PlanTrafficPolicies)
	auth.POST("/traffic-policies/commit", handler.CommitTrafficPolicies)
	auth.POST("/traffic-policies/impact", handler.TrafficPolicyImpact)

	// Configuration Management APIs
	auth.GET("/config", handler.GetConfig)
	admin.POST("/config/profile", handler.PreviewDeploymentProfile)
	auth.GET("/config/raw", handler.GetRawConfig)
	auth.PUT("/config", handler.UpdateConfig)
	auth.POST("/config/validate", handler.ValidateConfig)
	auth.GET("/core", handler.GetCoreInfo)
	auth.GET("/changes/options", handler.DownloadOptions)
	auth.POST("/changes/impact", handler.ChangeImpact)
	auth.GET("/changes/revisions", handler.ChangeRevisions)
	auth.GET("/changes/current", handler.CurrentChange)
	auth.POST("/changes/plan", handler.PlanChange)
	admin.POST("/changes/:id/commit", handler.CommitChange)
	admin.POST("/changes/:id/activate", handler.ActivateChange)
	auth.GET("/config/backup", handler.GetBackupConfig)
	auth.POST("/config/rollback", handler.RollbackConfig)

	// Config version history
	auth.GET("/config/versions", handler.ListConfigVersions)
	auth.DELETE("/config/versions/batch", handler.DeleteConfigVersionsBatch)
	auth.GET("/config/versions/:id", handler.GetConfigVersion)
	auth.POST("/config/versions/:id/rollback", handler.RollbackToConfigVersion)
	auth.DELETE("/config/versions/:id", handler.DeleteConfigVersion)

	// Application settings
	auth.GET("/settings", handler.GetSettings)
	auth.GET("/settings/device-labels", handler.GetDeviceLabels)
	auth.PUT("/settings/device-labels", handler.SetDeviceLabel)
	auth.PUT("/settings", handler.UpdateSettings)
	// Subscription info-label keywords. Registered under /settings rather than
	// /subscriptions because the latter already owns a ":id" wildcard at that
	// position, which a static sibling segment would collide with.
	auth.GET("/settings/subscription-info-keywords", handler.GetSubscriptionInfoKeywords)
	auth.PUT("/settings/subscription-info-keywords", handler.UpdateSubscriptionInfoKeywords)

	// Node Parsing API
	admin.POST("/node-shares", handler.CreateNodeShare)
	admin.DELETE("/node-shares/:id", handler.RevokeNodeShare)
	admin.POST("/node-shares/preview", handler.PreviewNodeShare)
	admin.POST("/node-shares/import", handler.ImportNodeShare)
	v1.POST("/node-shares/resolve", handler.ResolveNodeShare)
	admin.POST("/inbounds/quick", handler.QuickInbound)

	auth.POST("/nodes/parse", handler.ParseNodes)
	auth.POST("/nodes/from-inbound", handler.PreviewClientProfile)

	// Outbound Management APIs
	auth.GET("/outbounds", handler.GetOutbounds)
	auth.POST("/outbounds", handler.AddOutbound)
	auth.POST("/outbounds/batch", handler.AddOutboundsBatch)
	auth.DELETE("/outbounds/batch", handler.DeleteOutboundsBatch)
	auth.GET("/outbounds/groups", handler.GetOutboundGroups)
	auth.GET("/outbounds/:tag", handler.GetOutboundByTag)
	auth.PUT("/outbounds/:tag", handler.UpdateOutbound)
	auth.DELETE("/outbounds/:tag", handler.DeleteOutbound)
	auth.PUT("/outbounds/:tag/members", handler.UpdateOutboundMembers)

	// DNS Management APIs
	auth.GET("/dns", handler.GetDNS)
	// Diagnostics: resolve a domain through sing-box and explain which rule
	// handled it. POST because it performs live queries.
	auth.POST("/dns/probe", handler.ProbeDNS)
	auth.POST("/dns/verify", handler.VerifyDNS)
	admin.POST("/dns/cache/:target/flush", handler.FlushDNS)
	// SSE. Same probe, reported phase by phase — see StreamProbeDNS for what
	// is genuinely streamed and what deliberately is not.
	auth.POST("/dns/probe/stream", handler.StreamProbeDNS)
	auth.PUT("/dns", handler.UpdateDNS)

	auth.GET("/dns/servers", handler.GetDNSServers)
	auth.POST("/dns/servers", handler.AddDNSServer)
	auth.GET("/dns/servers/:tag", handler.GetDNSServerByTag)
	auth.PUT("/dns/servers/:tag", handler.UpdateDNSServer)
	auth.DELETE("/dns/servers/:tag", handler.DeleteDNSServer)

	auth.GET("/dns/hosts", handler.GetDNSHosts)
	auth.PUT("/dns/hosts", handler.UpdateDNSHosts)

	auth.GET("/dns/rules", handler.GetDNSRules)
	auth.POST("/dns/rules", handler.AddDNSRule)
	// Several rules in ONE config write. The evaluate/respond group behind a
	// parallel-resolution race only works as a complete ordered set, and a
	// partially applied one breaks resolution rather than slowing it.
	auth.POST("/dns/rules/batch", handler.AddDNSRulesBatch)
	// Collection-level PUT = reorder, as for /route/rules.
	auth.PUT("/dns/rules", handler.ReorderDNSRules)
	auth.PUT("/dns/rules/:index", handler.UpdateDNSRule)
	auth.DELETE("/dns/rules/:index", handler.DeleteDNSRule)

	// Inbound Management APIs
	auth.GET("/system/instance", handler.GetInstance)
	auth.GET("/system/instance/topology", handler.GetInstanceTopology)
	admin.PUT("/settings/instance", handler.SaveInstance)
	auth.GET("/endpoints", handler.ListEndpoints)
	admin.GET("/endpoints/:tag", handler.GetEndpoint)
	admin.POST("/endpoints", handler.SaveEndpoint)
	admin.PUT("/endpoints/:tag", handler.SaveEndpoint)
	admin.DELETE("/endpoints/:tag", handler.SaveEndpoint)

	auth.GET("/inbounds", handler.GetInbounds)
	auth.POST("/inbounds", handler.AddInbound)
	auth.GET("/inbounds/:tag", handler.GetInboundByTag)
	auth.PUT("/inbounds/:tag", handler.UpdateInbound)
	auth.DELETE("/inbounds/:tag", handler.DeleteInbound)

	// Key material for inbound TLS. Nothing is stored: the form decides.
	auth.POST("/generate/reality-keypair", handler.GenerateRealityKeyPair)
	auth.POST("/generate/tls-certificate", handler.GenerateTLSCertificate)

	// Route Management APIs
	auth.GET("/route/rules", handler.GetRouteRules)
	auth.POST("/route/rules", handler.AddRouteRule)
	// Collection-level PUT = reorder. `/route/rules/:index` owns the next path
	// segment, so a static `/route/rules/order` would collide in the router.
	auth.PUT("/route/rules", handler.ReorderRouteRules)
	auth.PUT("/route/rules/:index", handler.UpdateRouteRule)
	auth.DELETE("/route/rules/:index", handler.DeleteRouteRule)
	// Diagnostics: predict the outbound a destination would leave through,
	// BEFORE any connection is made. POST because it may ask the running
	// sing-box to resolve the name. Static sibling of /route/rules, so no
	// wildcard collision — nothing owns `/route/:x`.
	auth.POST("/route/probe", handler.ProbeRoute)

	// Dual-stack diagnostics: does this domain work over IPv4 AND IPv6, and
	// does each family go where the config says it should?
	//
	// Its own /diagnostics prefix because the feature spans DNS and route,
	// and because /dns/:x and /route/:x already own wildcards at that path
	// position — a static sibling there collides in the Hertz router, the
	// same reason /settings/subscription-info-keywords lives where it does.
	auth.POST("/diagnostics/dual-stack", handler.ProbeDualStack)
	auth.POST("/diagnostics/dual-stack/stream", handler.StreamProbeDualStack)

	// Live traffic for the Overview diagram (SSE). Proxied through the panel so
	// the Clash API secret stays server-side — see traffic_handler.go.
	auth.GET("/traffic/flow/stream", handler.StreamTrafficFlow)

	// Runtime: what the RUNNING sing-box is doing, as opposed to what the
	// config says. Served through the panel for the same reason as the traffic
	// stream — the Clash API secret stays server-side.
	//
	// Outbound tags travel in the request BODY, never in the path: a tag is
	// free text (spaces, emoji, "|", sometimes "/"), and none of that survives
	// a path segment reliably. That also keeps this prefix free of wildcards,
	// so nothing here can collide with a static sibling in the Hertz router.
	// Reads and latency tests are open to any signed-in user; the two
	// operations that change live traffic — switching a node and closing
	// connections — are admin-only.
	auth.GET("/runtime/proxies", handler.GetRuntimeProxies)
	auth.GET("/runtime/proxies/history", handler.GetRuntimeNodeHistory)
	auth.POST("/runtime/proxies/delay", handler.TestRuntimeProxy)
	auth.POST("/runtime/proxies/group-delay", handler.TestRuntimeGroup)
	admin.PUT("/runtime/proxies/selection", handler.SelectRuntimeProxy)
	admin.PUT("/runtime/proxies/auto-selection", handler.SetRuntimeAutoSelection)
	auth.GET("/runtime/connections/stream", handler.StreamRuntimeConnections)
	auth.POST("/runtime/connections/trace", handler.TraceConnection)
	admin.DELETE("/runtime/connections", handler.CloseRuntimeConnections)
	admin.DELETE("/runtime/connections/:id", handler.CloseRuntimeConnection)

	// Route Rule-sets
	admin.GET("/route/local-rule-file", handler.ReadLocalRuleFile)
	admin.PUT("/route/local-rule-file", handler.WriteLocalRuleFile)
	auth.GET("/route/rule-sets", handler.GetRuleSets)
	admin.POST("/route/rule-sets/refresh", handler.RefreshRuleSet)
	auth.POST("/route/rule-sets", handler.AddRuleSet)
	auth.GET("/route/rule-sets/:tag", handler.GetRuleSetByTag)
	auth.GET("/route/rule-sets/:tag/references", handler.GetRuleSetReferences)
	auth.PUT("/route/rule-sets/:tag", handler.UpdateRuleSet)
	auth.DELETE("/route/rule-sets/:tag", handler.DeleteRuleSet)

	auth.GET("/route/final", handler.GetRouteFinal)
	auth.PUT("/route/final", handler.UpdateRouteFinal)

	// Log Configuration APIs
	auth.GET("/log", handler.GetLog)
	auth.PUT("/log", handler.UpdateLog)

	// Experimental Configuration APIs
	auth.GET("/experimental/clash-api", handler.GetClashAPI)
	auth.PUT("/experimental/clash-api", handler.UpdateClashAPI)

	auth.GET("/experimental/cache-file", handler.GetCacheFile)
	auth.PUT("/experimental/cache-file", handler.UpdateCacheFile)

	auth.GET("/experimental/v2ray-api", handler.GetV2RayAPI)
	auth.PUT("/experimental/v2ray-api", handler.UpdateV2RayAPI)

	// Service Control APIs
	auth.GET("/service/status", handler.GetServiceStatus)
	auth.GET("/service/logs", handler.GetServiceLogs)
	// SSE. Seeded by the request above: the client fetches the backlog, then
	// opens this with the cursor it came back with.
	auth.GET("/service/logs/stream", handler.StreamServiceLogs)
	// The panel's OWN log — the second tab on the Logs page. Same shape as the
	// pair above so the viewer swaps URLs rather than branching.
	auth.GET("/system/logs", handler.GetAppLogs)
	auth.GET("/system/logs/stream", handler.StreamAppLogs)
	auth.POST("/service/start", handler.StartService)
	auth.POST("/service/stop", handler.StopService)
	auth.POST("/service/restart", handler.RestartService)

	// Subscription Management APIs
	auth.GET("/subscription-orphans", handler.GetOrphanSubscriptions)
	admin.POST("/subscription-orphans/cleanup", handler.CleanupOrphanSubscriptions)
	auth.GET("/subscriptions", handler.GetSubscriptions)
	auth.POST("/subscriptions", handler.AddSubscription)
	auth.GET("/subscriptions/:id", handler.GetSubscriptionByID)
	auth.PUT("/subscriptions/:id", handler.UpdateSubscription)
	auth.DELETE("/subscriptions/:id", handler.DeleteSubscription)
	auth.POST("/subscriptions/:id/update", handler.UpdateSubscriptionContent)

	// Subscription quality metrics: availability + latency sampled over time.
	//
	// A prefix of its own rather than /subscriptions/... because that path
	// already owns a ":id" wildcard at the next segment, and a static sibling
	// there collides in the Hertz router — the same reason
	// /settings/subscription-info-keywords lives where it does.
	auth.GET("/subscription-probes/status", handler.GetProbeStatus)
	auth.PUT("/subscription-probes/settings", handler.UpdateProbeSettings)
	auth.GET("/subscription-probes/:id/history", handler.GetProbeHistory)
	auth.GET("/subscription-probes/:id/nodes", handler.GetProbeNodes)
	auth.POST("/subscription-probes/:id/run", handler.RunProbe)

	// Outbound Node Rules APIs (Filters + Groups, auto-grouping)
	auth.GET("/node-rules", handler.GetNodeRules)
	auth.POST("/node-rules/apply", handler.ApplyNodeRules)
	auth.POST("/node-rules/preview", handler.PreviewNodeRules)
	auth.GET("/node-rules/keywords", handler.GetNodeRuleKeywords)
	auth.GET("/node-rules/templates", handler.GetNodeRuleTemplates)
	auth.POST("/node-rules/templates/:id/apply", handler.ApplyNodeRuleTemplate)
	auth.GET("/node-rules/filters", handler.GetFilters)
	auth.POST("/node-rules/filters", handler.CreateFilter)
	auth.PUT("/node-rules/filters/:id", handler.UpdateFilter)
	auth.DELETE("/node-rules/filters/:id", handler.DeleteFilter)
	auth.GET("/node-rules/groups", handler.GetGroups)
	auth.POST("/node-rules/groups", handler.CreateGroup)
	auth.PUT("/node-rules/groups/:id", handler.UpdateGroup)
	auth.DELETE("/node-rules/groups/:id", handler.DeleteGroup)

	// Scheduler Management APIs
	auth.GET("/scheduler/status", handler.schedulerHandler.GetStatus)
	auth.POST("/scheduler/start", handler.schedulerHandler.Start)
	auth.POST("/scheduler/stop", handler.schedulerHandler.Stop)
	auth.POST("/scheduler/trigger", handler.schedulerHandler.Trigger)
	auth.GET("/scheduler/jobs", handler.schedulerHandler.GetJobs)

	// Installation APIs
	auth.POST("/install", handler.InstallSingBox)
	auth.GET("/install/task/:task_id", handler.GetInstallTask)
	auth.GET("/install/status", handler.GetInstallStatus)
	auth.POST("/update", handler.UpdateSingBox)

	// Dashboard APIs
	auth.POST("/dashboard/download", handler.DownloadDashboard)
	auth.POST("/dashboard/upload", handler.UploadDashboard)
	auth.GET("/dashboard/task/:task_id", handler.GetDashboardTask)
	auth.GET("/dashboard/status", handler.GetDashboardStatus)

	// Host details for the Settings "About" card (arch, kernel, distribution,
	// sing-box + panel versions). Signed-in users only — see
	// SystemInfoResponse for why the public surface stays coarser.
	auth.GET("/system/info", handler.GetSystemInfo)
	// LAN devices for the route rule source_mac_address / source_hostname
	// pickers. Behind auth: it names every device on the network.
	auth.GET("/system/lan-clients", handler.GetLANClients)

	// App version / self-update APIs.
	// Reading is available to any signed-in user; performing the update
	// replaces the binary on disk and restarts the process, so it is admin-only.
	auth.GET("/version", handler.GetVersionStatus)
	auth.GET("/version/releases", handler.ListVersions)
	auth.GET("/version/task/:task_id", handler.GetVersionUpdateTask)
	admin.POST("/version/update", handler.StartVersionUpdate)
	// opkg-managed installs cannot self-update (opkg's prerm stops this
	// service), so the panel prepares a verified .ipk and hands back the
	// command instead of running it.
	admin.POST("/version/prepare-package", handler.PrepareVersionPackage)
	admin.POST("/version/install-package", handler.InstallVersionPackage)

	// GitHub sign-in (OAuth device flow). The issued token is an instance-wide
	// credential used for every outbound GitHub call, so everything that
	// creates or destroys it is admin-only. Status is readable by any signed-in
	// user so the update card can explain a rate-limited check.
	auth.GET("/github/auth/status", handler.GetGitHubAuthStatus)
	admin.POST("/github/auth/device", handler.StartGitHubLogin)
	admin.GET("/github/auth/device/:session_id", handler.GetGitHubLoginSession)
	admin.DELETE("/github/auth/device/:session_id", handler.CancelGitHubLogin)
	admin.DELETE("/github/auth", handler.SignOutGitHub)

	// Initialization APIs
	auth.GET("/init/status", handler.GetInitStatus)
	auth.POST("/init/complete", handler.CompleteInit)
	auth.POST("/init/reset", handler.ResetInit)

	// Template APIs
	auth.GET("/templates/rule-sets", handler.GetDefaultRuleSets)
}
