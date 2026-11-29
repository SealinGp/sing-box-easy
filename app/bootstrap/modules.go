package bootstrap

import (
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/database"
	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics"
	"github.com/SealinGp/sing-box-easy/app/pkg/nodehistory"
	"github.com/SealinGp/sing-box-easy/app/pkg/platform/sysinfo"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/sections"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/repo"
	"github.com/SealinGp/sing-box-easy/app/pkg/system"
	"github.com/SealinGp/sing-box-easy/app/pkg/traffic"
	"github.com/SealinGp/sing-box-easy/app/pkg/trafficpolicy"

	"github.com/SealinGp/sing-box-easy/app/pkg/appconfig"
	"github.com/SealinGp/sing-box-easy/app/pkg/appupdate"
	"github.com/SealinGp/sing-box-easy/app/pkg/githubauth"
	"github.com/SealinGp/sing-box-easy/app/pkg/identity"
	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"github.com/SealinGp/sing-box-easy/app/pkg/proxies"
	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/history"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/install"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/install/state"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription"
)

// Modules contains application-owned dependencies and background lifecycles.
type Modules struct {
	TrafficPolicies     *trafficpolicy.Service
	System              *system.Service
	Installation        *install.Service
	TrafficService      *traffic.Service
	Proxies             *proxies.Service
	SettingsService     *settings.Service
	Diagnostics         *diagnostics.Service
	Outbounds           *outbounds.Service
	Configuration       *sections.Service
	ConfigService       *config.Service
	ConfigManager       *config.Manager
	ServiceController   *singbox.Controller
	SubscriptionManager *subscription.Service
	Installer           *install.Manager
	DashboardManager    *install.DashboardManager
	InitStateManager    state.InitStateManager
	VersionStore        *history.StoreXORM
	VersionCleaner      *history.Cleaner
	SettingsManager     *settings.ManagerXORM
	NodeRulesManager    *rules.ManagerXORM
	UserManager         identity.UserManager
	Updater             *appupdate.Updater
	GithubAuth          *githubauth.Manager
	// authEnabled is the resolved login requirement (server.auth × platform).
	// false means every request runs as an administrator.
	AuthEnabled bool
	// systemType is the detected distribution family, probed once at startup.
	// It drives both the auth default and the frontend's navigation layout.
	SystemType sysinfo.SystemType
}

// New constructs dependencies with one explicitly shared database engine.
// authMode is the raw server.auth config value (auto/enabled/disabled).
func New(
	configPath, singBoxPath string,
	adminUser, adminPass string,
	githubConfig appconfig.GitHubConfig,
	authMode string,
) (*Modules, error) {
	e, err := database.GetEngine()
	if err != nil {
		return nil, err
	}
	configManager := config.NewManager(configPath, singBoxPath, "") // Use default template path
	serviceController := singbox.NewController(configManager, singBoxPath)
	trafficPolicies, err := trafficpolicy.New(e, configManager)
	if err != nil {
		return nil, err
	}

	initStateManager := state.NewManagerXORM(e)

	// Config version history (DB-backed) + application settings.
	versionStore := history.NewStoreXORM(e)
	versionCleaner := history.NewCleaner(versionStore, history.DefaultMaxAge)
	settingsManager := settings.NewManagerXORM(e)
	nodeHistory := nodehistory.NewStore(e, func() (time.Duration, int) {
		return time.Duration(settingsManager.GetProbeRetentionDays()) * 24 * time.Hour, settingsManager.GetProbeMaxPoints()
	})
	if err := nodeHistory.Init(); err != nil {
		return nil, err
	}
	configManager.SetVersionStore(versionStore)

	// Pass initStateManager and configManager to installer
	installerManager := install.NewManager(initStateManager, configManager)
	dashboardManager := install.NewDashboardManager(initStateManager, configManager)

	// Outbound Node Rules manager (Filters + Groups) — drives auto-grouping of
	// subscription nodes.
	nodeRulesManager := rules.NewManagerXORM(e)

	subscriptionManager := subscription.NewService(configManager, repo.NewStore(e), nodeRulesManager, settingsManager, serviceController)
	if err := subscriptionManager.Init(); err != nil {
		return nil, err
	}
	if err := subscriptionManager.ConfigureProbes(e, settingsManager, nodeHistory); err != nil {
		return nil, err
	}

	// Initialize user manager
	userManager := identity.NewManagerXORM(e, adminUser, adminPass)

	// Self-update manager (GitHub releases -> binary + frontend swap + restart).
	// The token is resolved per request from settings, so signing in through
	// the UI lifts the GitHub rate limit without a restart.
	updater := appupdate.NewUpdater(githubConfig.Proxy, settingsManager.GetGitHubToken)

	// GitHub sign-in (OAuth device flow) — issues the token the updater reads.
	//
	// The client ID is resolved per call, database first: an operator can paste
	// one into Settings and sign in immediately, with app.yml /
	// GITHUB_OAUTH_CLIENT_ID remaining the fallback for headless deployments
	// that prefer to bake it in.
	fallbackClientID := strings.TrimSpace(githubConfig.OAuthClientID)
	githubAuth := githubauth.NewManager(
		func() string {
			if stored := settingsManager.GetGitHubOAuthClientID(); stored != "" {
				return stored
			}
			return fallbackClientID
		},
		githubConfig.Proxy,
		settingsManager,
	)

	systemType := sysinfo.DetectSystemType()
	authEnabled := resolveAuthEnabled(authMode, systemType)
	if !authEnabled {
		logger.Warn("==================================================================")
		logger.Warn("AUTHENTICATION IS DISABLED — every visitor has admin access.")
		logger.Warn("Anyone who can reach this panel's port can control sing-box.")
		logger.Warn("Set server.auth: enabled in app.yml to require login.")
		logger.Warn("==================================================================")
	}

	return &Modules{
		TrafficPolicies:     trafficPolicies,
		System:              system.New(configManager.GetConfigPath(), database.Path(), serviceController),
		Installation:        install.NewService(installerManager, dashboardManager, configManager, initStateManager),
		TrafficService:      traffic.NewService(configManager),
		Proxies:             proxies.NewService(configManager, nodeHistory),
		SettingsService:     settings.NewService(settingsManager, configManager, githubAuth.Configured),
		Diagnostics:         diagnostics.New(configManager, serviceController),
		Outbounds:           outbounds.New(configManager, nodeRulesManager),
		Configuration:       sections.New(configManager),
		ConfigService:       config.NewService(configManager),
		ConfigManager:       configManager,
		ServiceController:   serviceController,
		SubscriptionManager: subscriptionManager,
		Installer:           installerManager,
		DashboardManager:    dashboardManager,
		InitStateManager:    initStateManager,
		VersionStore:        versionStore,
		VersionCleaner:      versionCleaner,
		SettingsManager:     settingsManager,
		NodeRulesManager:    nodeRulesManager,
		UserManager:         userManager,
		Updater:             updater,
		GithubAuth:          githubAuth,
		AuthEnabled:         authEnabled,
		SystemType:          systemType,
	}, nil
}

// Init initializes all components and returns error if any fails
func (h *Modules) Init() error {
	// Initialize state manager
	if err := h.InitStateManager.Init(); err != nil {
		return err
	}

	// Initialize installer manager
	if err := h.Installer.Init(); err != nil {
		return err
	}

	// Initialize config version store + settings, then apply the configured
	// retention count to the config manager.
	if err := h.VersionStore.Init(); err != nil {
		return err
	}
	if err := h.SettingsManager.Init(); err != nil {
		return err
	}
	if err := h.Proxies.ConfigureAutoSelection(h.SettingsManager); err != nil {
		return err
	}
	h.ConfigManager.SetKeepVersions(h.SettingsManager.GetConfigVersionsKeep())

	// Initialize node-rules tables + seed the mandatory fallback Filter.
	if err := h.NodeRulesManager.Init(); err != nil {
		return err
	}

	// Initialize user manager (sync tables, seed admin)
	if err := h.UserManager.Init(); err != nil {
		return err
	}

	return nil
}

// Start starts background work after every repository has been initialized.
func (h *Modules) Start() error {
	if err := h.SubscriptionManager.StartBackground("*/5 * * * *"); err != nil {
		return err
	}
	if err := h.VersionCleaner.Start(history.DefaultCleanupCron); err != nil {
		h.SubscriptionManager.StopBackground()
		return err
	}
	h.Proxies.StartAutoSelection()
	return nil
}

// Close drains workers before the caller closes the database.
func (h *Modules) Close() {
	h.Proxies.StopAutoSelection()
	h.SubscriptionManager.StopBackground()
	h.VersionCleaner.Stop()
}

func resolveAuthEnabled(mode string, systemType sysinfo.SystemType) bool {
	switch mode {
	case appconfig.AuthDisabled:
		return false
	case appconfig.AuthAuto:
		return systemType != sysinfo.SystemOpenWRT
	default: // appconfig.AuthEnabled and anything unexpected
		return true
	}
}
