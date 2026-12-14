package compatibility

import (
	"context"
	"encoding/json"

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
		rule := Rule{feature: item, Locations: found[item.ID], Installed: assess(item.ID, installed.Version), Running: assess(item.ID, running.Version)}
		if len(rule.Locations) > 0 {
			rule.Guided = CanMigrate(installed, item.ID)
			rule.Targets = map[string]impact{}
			for _, target := range targets {
				rule.Targets[target.Version] = assess(item.ID, target.Version)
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
