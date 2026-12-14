package compatibility

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

type Rule struct {
	Guided bool `json:"guided,omitempty"`
	feature
	Locations []Location        `json:"locations,omitempty"`
	Installed impact            `json:"installed"`
	Running   impact            `json:"running"`
	Targets   map[string]impact `json:"targets,omitempty"`
}

type Report struct {
	DownloadClients bool       `json:"download_clients"`
	Catalog         string     `json:"catalog"`
	Revision        string     `json:"revision"`
	Rules           []Rule     `json:"rules"`
	Logs            *LogReview `json:"logs,omitempty"`
}

type Profile struct {
	Installed     core.Build   `json:"installed"`
	Running       core.Build   `json:"running"`
	Candidates    []core.Build `json:"candidates"`
	Compatibility Report       `json:"compatibility"`
}

// Capabilities preserves the editor gates even if only partial evidence is available.
func (p Profile) Capabilities() core.CoreCapabilities {
	version, _ := core.ParseCoreVersion("sing-box version " + p.Installed.Version)
	return core.CapabilitiesForCoreVersion(version)
}

func runningBuild(ctx context.Context, raw []byte) core.Build {
	missing := core.Build{Source: "unavailable"}
	var source struct {
		Experimental struct {
			Clash config.ClashAPISettings `json:"clash_api"`
		} `json:"experimental"`
	}
	if json.Unmarshal(raw, &source) != nil {
		return missing
	}
	clash := source.Experimental.Clash
	client, err := clashapi.NewFromValues(clash.ExternalController, clash.Secret)
	if err != nil {
		return missing
	}
	version := client.RunningVersion(ctx)
	if version == "" {
		return missing
	}
	return core.Describe(version, "clash")
}

func inspect(raw []byte, installed, running core.Build) Profile {
	found, revision := scan(raw)
	targets := candidates()
	report := Report{Catalog: catalogVersion, Revision: revision, DownloadClients: CanEditDownloads(installed)}
	for _, item := range catalog {
		rule := Rule{feature: item, Locations: found[item.ID], Installed: found.severity(item.ID, installed.Version), Running: found.severity(item.ID, running.Version)}
		if len(rule.Locations) > 0 {
			rule.Guided = CanMigrate(installed, item.ID)
			rule.Targets = map[string]impact{}
			for _, target := range targets {
				rule.Targets[target.Version] = found.severity(item.ID, target.Version)
			}
		}
		report.Rules = append(report.Rules, rule)
	}
	return Profile{Installed: installed, Running: running, Candidates: targets, Compatibility: report}
}

// Read takes a fresh document snapshot even on a profile cache hit. Failure
// of one evidence source does not prevent review of the others.
func Read(ctx context.Context, documents *config.Service, controller *singbox.Controller, evidence bool) Profile {
	installed := documents.InstalledBuild(ctx)
	document, _ := documents.Current()
	profile := inspect(document.Raw, installed, runningBuild(ctx, document.Raw))
	if evidence && controller != nil {
		chunk, err := controller.TailLogs(tailSize, "")
		if err != nil {
			chunk = singbox.LogChunk{Source: "unavailable"}
		}
		logs := reviewLogs(chunk)
		profile.Compatibility.Logs = &logs
	}
	return profile
}

// An explicit query matcher disables legacy DNS mode across the whole
// document. Referenced rule sets alone cannot establish their contents.
func (l locations) severity(id, version string) impact {
	base := assess(id, version)
	if id != "mixed_dns" || base != review || len(l["dns_strategy"])+len(l["dns_address"]) == 0 {
		return base
	}
	entry, ok := Reviewed(version)
	if !ok || entry.Advisory {
		return base
	}
	for _, loc := range l[id] {
		if strings.HasSuffix(loc.Path, ".query_type") || strings.HasSuffix(loc.Path, ".ip_version") {
			return blocker
		}
	}
	return base
}
