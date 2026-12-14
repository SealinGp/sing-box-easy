// Package compatibility reviews saved JSON and separate, bounded runtime
// evidence. Nothing in the review path validates, rewrites or starts a core.
package compatibility

import (
	"fmt"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

const catalogVersion = "4"
const preview = "1.15.0-beta.1"
const migration = "https://sing-box.sagernet.org/migration/"
const ruleSetDocs = "https://sing-box.sagernet.org/configuration/rule-set/#http_client"
const release = "https://github.com/SagerNet/sing-box/blob/"

type feature struct {
	ID      string `json:"id"`
	Marker  string `json:"marker,omitempty"`
	Docs    string `json:"docs"`
	Since   string `json:"since,omitempty"`
	Removal string `json:"removal,omitempty"`
	Fixture string `json:"fixture"`
}

// Markers are upstream descriptions, independent of timestamps, locale
// prefixes or the version in which a feature was deprecated.
var catalog = []feature{
	{"download_detour", "legacy `download_detour` remote rule-set option", ruleSetDocs, "1.14.0", "1.16.0", "legacy_run"},
	{"client_conflict", "http_client is conflict with deprecated download_detour", ruleSetDocs, "1.14.0", "", "both_run"},
	{"empty_direct", "detour to an empty direct outbound", ruleSetDocs, "1.14.0", "", "simple_replace_run"},
	{"implicit_client", "implicit default HTTP client using default outbound for remote rule-sets", ruleSetDocs, "1.14.0", "1.16.0", "implicit_run"},
	{"tun_stack", "`stack` option in TUN", release + "v" + preview + "/docs/migration.md#migrate-tun-stack", "1.15.0", "1.17.0", "tun-stack"},
	{"dns_address", "Legacy Address Filter Fields in DNS rules", migration + "#migrate-address-filter-fields-to-response-matching", "1.14.0", "1.16.0", "dns-address"},
	{"dns_empty", "Legacy `rule_set_ip_cidr_accept_empty` DNS rule item", migration + "#migrate-address-filter-fields-to-response-matching", "1.14.0", "1.16.0", "dns-empty"},
	{"dns_strategy", "Legacy `strategy` DNS rule action option", migration + "#migrate-dns-rule-action-strategy-to-rule-items", "1.14.0", "1.16.0", "dns-strategy"},
	{"mixed_dns", "", migration + "#ip_version-and-query_type-behavior-changes-in-dns-rules", "1.14.0", "", "mixed-dns"},
	{"independent_cache", "`independent_cache` DNS option", migration + "#migrate-independent-dns-cache", "1.14.0", "1.16.0", "dns_cache_check"},
	{"store_rdrc", "`store_rdrc` cache file option", migration + "#migrate-store-rdrc", "1.14.0", "1.16.0", "store-rdrc"},
	{"legacy_server", "legacy DNS server", migration + "#migrate-to-new-dns-server-formats", "1.12.0", "1.14.0", "legacy-server"},
	{"missing_outbound", "", release + "v1.14.5/docs/changelog.md", "1.14.5", "", "missing_outbound_check"},
	{"direct_action", "unknown rule action: direct", release + "v1.14.4/docs/changelog.md", "1.14.4", "1.14.4", "direct_action_check"},
	{"numeric_delay", "numeric `fallback_delay`", release + "v" + preview + "/docs/deprecated.md", "1.15.0", "1.17.0", "fallback_number_check"},
	{"duration_delay", "", release + "v1.14.5/option/rule_action.go", "1.14.5", "", "fallback_duration_check"},
}

// CanEditDownloads gates both the panel controls and the mutation service.
// A version string alone cannot identify the executable during a change.
func CanEditDownloads(b core.Build) bool {
	entry, ok := Reviewed(b.Version)
	return ok && !entry.Advisory && b.SHA256 != "" && b.Prerelease == ""
}

// These are offline snapshots of the reviewed fixtures. A release name
// never implies that a particular download or host was tested.
func candidates() []core.Build {
	versions := FixtureVersions(true, true)
	builds := make([]core.Build, 0, len(versions))
	for _, version := range versions {
		b := core.Describe(version, "fixtures")
		b.OS, b.Arch = "darwin", "arm64"
		b.Operations = []string{"check", "startup", "rule_set_fetch", "dns_log"}
		builds = append(builds, b)
	}
	return builds
}

type impact string

const (
	clear   impact = "clear"
	review  impact = "review"
	warning impact = "warning"
	blocker impact = "blocker"
	unknown impact = "unknown"
)

func assess(id, version string) impact {
	version = strings.TrimPrefix(version, "v")
	beta := version == preview
	v, err := core.ParseCoreVersion("sing-box version " + version)
	if err != nil || v.Major != 1 || (!beta && version != fmt.Sprintf("1.%d.%d", v.Minor, v.Patch)) {
		return unknown
	}
	if v.Minor == 12 && v.Patch >= 12 || v.Minor == 13 {
		switch id {
		case "legacy_server":
			return warning
		case "missing_outbound", "duration_delay", "client_conflict", "empty_direct":
			return review
		default:
			return clear
		}
	}
	entry, known := Reviewed(version)
	if !known {
		return unknown
	}
	switch id {
	case "client_conflict", "empty_direct", "legacy_server":
		return blocker
	case "missing_outbound":
		if entry.RejectMissing {
			return blocker
		}
		return review
	case "direct_action":
		if !entry.DirectAction {
			return blocker
		}
		return review
	case "numeric_delay":
		if beta {
			return warning
		}
		if !entry.NumericDelay {
			return blocker
		}
		return clear
	case "duration_delay":
		if !entry.DurationDelay {
			return blocker
		}
		return clear
	case "tun_stack":
		if beta {
			return warning
		}
		return review
	case "mixed_dns":
		return review
	case "download_detour", "implicit_client", "independent_cache", "store_rdrc":
		if beta {
			return blocker
		}
		return warning
	default:
		// DNS rule deprecations depend on mode, rule-set contents and
		// build options. Do not infer a tested startup failure from a date.
		if beta {
			return review
		}
		return warning
	}
}

// CanMigrate follows the installed decoder, never the selected upgrade target.
func CanMigrate(b core.Build, id string) bool {
	if !CanEditDownloads(b) {
		return false
	}
	entry, _ := Reviewed(b.Version)
	switch id {
	case "independent_cache", "store_rdrc":
		return true
	case "numeric_delay":
		return entry.DurationDelay
	case "duration_delay":
		return !entry.DurationDelay && entry.NumericDelay
	}
	return false
}
