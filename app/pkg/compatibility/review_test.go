package compatibility

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

func TestReportedEventsNeverDetermineConfigCounts(t *testing.T) {
	var sets []string
	var logs []string
	for i := 0; i < 26; i++ {
		sets = append(sets, fmt.Sprintf(`{"type":"remote","tag":"set-%d","url":"https://secret.example/api","download_detour":"direct"}`, i))
	}
	sets = append(sets, `{"type":"local","tag":"local","path":"secret.json"}`)
	for i := 0; i < 51; i++ {
		logs = append(logs, fmt.Sprintf("2026-12-14 10:11:%02d sing-box[%d]: \x1b[33mWARN\x1b[0m legacy `download_detour` remote rule-set option is deprecated in sing-box 1.14.0 and will be removed in sing-box 1.16.0.", i, 100+i))
	}
	raw := []byte(`{"route":{"rule_set":[` + strings.Join(sets, ",") + `]}}`)
	p := inspect(raw, core.Describe("1.14.7", "executable"), core.Describe("1.14.0", "clash"))
	report := p.Compatibility
	issues := 0
	for _, rule := range report.Rules {
		if len(rule.Locations) == 0 {
			continue
		}
		issues++
		if rule.ID != "download_detour" || rule.Installed != warning || rule.Running != warning || rule.Targets[preview] != blocker || rule.Removal != "1.16.0" || len(rule.Locations) != 26 || rule.Locations[25].Path != "route.rule_set[25].download_detour" {
			t.Fatalf("unexpected finding: %+v", rule)
		}
	}
	if issues != 1 {
		t.Fatalf("%d findings", issues)
	}
	observed := reviewLogs(singbox.LogChunk{Source: singbox.LogSourceSyslog, Lines: logs})
	groups := observed.Events["download_detour"]
	if len(groups) != 1 || groups[0].Version != "unknown" || groups[0].Count != 51 || groups[0].First != "2026-12-14 10:11:00" || groups[0].Last != "2026-12-14 10:11:50" {
		t.Fatalf("events %+v", observed)
	}
	stale := inspect([]byte("{}"), p.Installed, p.Running)
	if stale.Compatibility.Revision == report.Revision || len(stale.Compatibility.Rules[0].Locations) != 0 {
		t.Fatal("old warnings cannot create active findings")
	}
	body, err := json.Marshal(p)
	if err != nil || strings.Contains(string(body), "secret") || !strings.Contains(string(body), `"id":"download_detour"`) {
		t.Fatalf("unsafe profile or missing rule: %v", err)
	}
}

func TestEvidenceScopeAndIdentity(t *testing.T) {
	logs := []string{"sing-box[22]: INFO sing-box version 1.14.1", "sing-box[23]: INFO sing-box version 1.14.5"}
	for _, pid := range []int{22, 23, 22} {
		logs = append(logs, fmt.Sprintf("sing-box[%d]: WARN legacy `download_detour` remote rule-set option is deprecated", pid))
	}
	logs = append(logs, "WARN future setting is deprecated, password=secret", "INFO migration complete", "INFO previous WARN deprecated", "WARN network is down")
	report := reviewLogs(singbox.LogChunk{Source: "file", Lines: logs})
	groups := report.Events["download_detour"]
	if len(groups) != 2 || groups[0].Count != 2 || groups[1].Version != "1.14.5" || len(report.Events["unclassified"]) != 1 {
		t.Fatalf("groups %+v", report)
	}
	if len(reviewLogs(singbox.LogChunk{Source: "memory", Lines: logs}).Events) > 0 {
		t.Fatal("panel messages used as core evidence")
	}
	if len(reviewLogs(singbox.LogChunk{Source: "file", Lines: append(logs, make([]string, tailSize)...)}).Events) > 0 {
		t.Fatal("unbounded tail")
	}
}

func TestReadPreservesOldDocumentWithoutAnInstalledBinary(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/version" || r.Header.Get("Authorization") != "Bearer test-secret" {
			t.Error("unexpected controller request")
		}
		fmt.Fprint(w, `{"version":"sing-box 1.13.11"}`)
	}))
	defer server.Close()
	raw := fmt.Sprintf(`{"future":{"opaque":true},"experimental":{"clash_api":{"secret":"test-secret","external_controller":%q}},"dns":{"servers":[{"address":"local","tag":"local"}]}}`, strings.TrimPrefix(server.URL, "http://"))
	file := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	p := Read(context.Background(), config.NewService(config.NewManager(file, file+".absent", "")), nil, true)
	if p.Installed.Version != "" || p.Running.Version != "1.13.11" || p.Compatibility.Revision == "" {
		t.Fatal("lost independent sources")
	}
	for _, item := range p.Compatibility.Rules {
		if item.ID == "legacy_server" && (item.Installed != unknown || item.Running != warning || item.Targets["1.14.0"] != blocker || len(item.Locations) != 1) {
			t.Fatal(item)
		}
	}
	if data, err := os.ReadFile(file); err != nil || string(data) != raw {
		t.Fatal("modified source")
	}
}

func TestReviewScopes(t *testing.T) {
	raw := []byte(`{
 "inbounds":[{"type":"tun","stack":"system"},{"type":"other","stack":"x"}],
 "outbounds":[{"type":"direct","tag":"bare"},{"type":"direct","tag":"configured","connect_timeout":"3s"}],
 "route":{"rules":[{"action":"direct"},{"action":"route-options","fallback_delay":300000000},{"action":"reject","fallback_delay":300}],
 "rule_set":[{"type":"remote","tag":["a","b"],"download_detour":"bare","http_client":{}},{"type":"remote","download_detour":"x","http_client":"client"},{"type":"remote","http_client":{"detour":"bare"}},{"type":"remote","http_client":{}},{"type":"remote","http_client":{"detour":"configured"}}]},
 "dns":{"independent_cache":true,"rules":[{"type":"logical","rules":[{"ip_cidr":"192.0.2.0/24"}]},{"query_type":"AAAA","strategy":"prefer_ipv4"},{"match_response":true,"ip_cidr":"192.0.2.0/24"}]},
 "experimental":{"cache_file":{"enabled":true,"store_rdrc":true}}
 }`)
	found, _ := scan(raw)
	for _, id := range []string{"download_detour", "client_conflict", "empty_direct", "implicit_client", "tun_stack", "dns_address", "dns_strategy", "independent_cache", "store_rdrc", "direct_action", "numeric_delay"} {
		if len(found[id]) != 1 {
			t.Errorf("%s => %+v", id, found[id])
		}
	}
	if len(found["mixed_dns"]) != 2 || len(found["download_detour"][0].Tags) != 2 {
		t.Fatal(found)
	}
	found, _ = scan([]byte(`{"http_clients":[{"tag":"default","engine":"go"}],"route":{"rule_set":[{"type":"remote"}]}}`))
	if len(found) != 0 {
		t.Fatal("first client is the default", found)
	}
	for _, tc := range []struct {
		id, version string
		want        impact
	}{
		{"numeric_delay", "1.14.4", clear}, {"numeric_delay", "1.14.5", blocker}, {"numeric_delay", "1.14.6", blocker}, {"numeric_delay", "1.14.7", clear}, {"numeric_delay", preview, warning},
		{"duration_delay", "1.14.4", blocker}, {"duration_delay", "1.14.5", clear}, {"direct_action", "1.14.4", blocker}, {"download_detour", "1.15.0", unknown}, {"download_detour", "1.14.0-beta.1", unknown}, {"tun_stack", preview, warning},
	} {
		if got := assess(tc.id, tc.version); got != tc.want {
			t.Errorf("%+v got %s", tc, got)
		}
	}
}

// The audit captures actual command results. A release preview must not turn
// a failed operation into a warning because another operation happened to pass.
func TestPreviewMatchesRecordedOperations(t *testing.T) {
	file, err := os.Open("../../../doc/architecture/sing-box-compatibility-results.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	rows, err := csv.NewReader(file).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	builds := candidates()
	if len(rows) != len(builds)+1 {
		t.Fatal("release coverage differs from the reviewed fixtures")
	}
	for i, row := range rows[1:] {
		data := map[string]string{}
		for j, key := range rows[0] {
			data[key] = row[j]
		}
		build := builds[i]
		if data["version"] != build.Version || data["platform"] != build.OS+"/"+build.Arch {
			t.Fatalf("wrong build for %s", data["version"])
		}
		checked := 0
		for _, item := range catalog {
			result, ok := data[item.Fixture]
			if !ok {
				continue
			}
			checked++
			got := assess(item.ID, build.Version)
			matches := result == "Fail" && got == blocker || result == "Pass with warning" && got == warning || result == "Pass" && (got == clear || got == review)
			if !matches {
				t.Errorf("%s %s recorded %s but review gave %s", build.Version, item.Fixture, result, got)
			}
		}
		if checked < 8 {
			t.Fatalf("lost fixture coverage for %s: %d operations", build.Version, checked)
		}
	}
}

func TestExplicitMixedDNSBlocksStableStartup(t *testing.T) {
	for _, raw := range []string{
		`{"dns":{"rules":[{"query_type":"A","strategy":"ipv4_only"}]}}`,
		`{"dns":{"rules":[{"ip_version":4},{"ip_cidr":"192.0.2.0/24"}]}}`,
	} {
		found, _ := scan([]byte(raw))
		for _, version := range FixtureVersions(true, false) {
			if got := found.severity("mixed_dns", version); got != blocker {
				t.Fatal(version, got)
			}
		}
		if found.severity("mixed_dns", "1.19.0") != unknown {
			t.Fatal("unreviewed release")
		}
	}
	found, _ := scan([]byte(`{"dns":{"rules":[{"rule_set":"external","strategy":"ipv4_only"}]}}`))
	if len(found["mixed_dns"]) != 0 {
		t.Fatal("inferred contents of external set")
	}
}

func TestMissingRuleOutboundAtDecoderBoundary(t *testing.T) {
	raw := []byte(`{"outbounds":[{"type":"direct","tag":"direct"}],"route":{"rules":[{"outbound":"absent","port":443}]}}`)
	report := inspect(raw, core.Describe("1.14.4", "executable"), core.Build{}).Compatibility
	for _, r := range report.Rules {
		if r.ID == "missing_outbound" {
			if r.Installed != review || r.Targets["1.14.5"] != blocker || len(r.Locations) != 1 || r.Locations[0].Path != "route.rules[0].outbound" || r.Locations[0].Tags[0] != "absent" {
				t.Fatal(r)
			}
			return
		}
	}
	t.Fatal("missing rule")
}
