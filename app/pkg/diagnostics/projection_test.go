package diagnostics

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"net/netip"
	"os"
	"path/filepath"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/route"
	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/ruleset"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/sagernet/bbolt"
	"github.com/sagernet/sing/common/varbin"
)

func probeService(t *testing.T, raw string) *Service {
	t.Helper()
	filename := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(filename, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	return New(config.NewManager(filename, "sing-box", ""), nil)
}

func probeCache(t *testing.T) string {
	t.Helper()
	filename := filepath.Join(t.TempDir(), "cache.db")
	db, err := bbolt.Open(filename, 0600, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	err = db.Update(func(tx *bbolt.Tx) error {
		parent, err := tx.CreateBucket([]byte("profile"))
		if err != nil {
			return err
		}
		sets, err := parent.CreateBucket([]byte("rule_set"))
		if err != nil {
			return err
		}
		content := []byte(`{"version":3,"rules":[{"domain":"test.example"},{"ip_cidr":"192.0.2.0/24"}]}`)
		var saved bytes.Buffer
		saved.WriteByte(1)
		if err := varbin.Write(&saved, binary.BigEndian, content); err != nil {
			return err
		}
		if err := binary.Write(&saved, binary.BigEndian, int64(1)); err != nil {
			return err
		}
		return sets.Put([]byte("a"), saved.Bytes())
	})
	if err != nil {
		t.Fatal(err)
	}
	return filename
}

func TestMigratedRuleSetKeepsAllProbesWorking(t *testing.T) {
	for _, client := range []string{`{"engine":"go"}`, `"rules-direct"`} {
		t.Run(client, func(t *testing.T) {
			raw := fmt.Sprintf(`{
 "http_clients":[{"tag":"rules-direct","engine":"go"}],
 "experimental":{"cache_file":{"enabled":true,"path":%q,"cache_id":"profile","future_option":true}},
 "outbounds":[{"type":"snell","tag":"proxy","new_option":true}],
 "endpoints":[{"type":"future","tag":"endpoint"}],
 "dns":{"servers":[{"type":"mdns","tag":"lan"},{"type":"udp","tag":"dns1","server":"192.0.2.10"}],
 "rules":[{"rule_set":"a","server":"dns1"}]},
 "route":{"default_http_client":"rules-direct",
 "rule_set":[{"type":"remote","tag":["a","b"],"url":"https://example.test/{tag}.json","initial_path":"{tag}.json","http_client":%s},
 {"type":"future","tag":"unknown"}],
 "rules":[{"rule_set":"a","outbound":"proxy","fallback_delay":"300ms"}],"final":"endpoint"}
 }`, probeCache(t), client)
			h := probeService(t, raw)
			value, err := h.ProbeRoute(context.Background(), RouteProbeRequest{Destination: "192.0.2.1"})
			if err != nil {
				t.Fatal(err)
			}
			r := value.(*route.Result)
			if !r.Exact || r.MatchedIndex != 0 || r.Outbound != "proxy" {
				t.Fatalf("route: %+v", r)
			}
			dnsRun, err := h.PrepareDNS(DNSProbeRequest{Domain: "test.example"})
			if err != nil {
				t.Fatal(err)
			}
			defer dnsRun.Close()
			if set := dnsRun.sets.Get("b"); set.Reason != ruleset.ReasonNotCached {
				t.Fatalf("missing expanded tag: %+v", set)
			}
			dnsResult, err := dnsRun.Run()
			if err != nil || !dnsResult.Attribution.Exact || dnsResult.Attribution.MatchedIndex != 0 || dnsResult.ResolvedServer == nil || dnsResult.ResolvedServer.Address != "192.0.2.10:53" {
				t.Fatalf("DNS: %+v, %v", dnsResult, err)
			}
			if servers := dnsRun.cfg.DNS.Servers; len(servers) != 2 || servers[0].Tag != "lan" || servers[0].Type != "mdns" {
				t.Fatalf("servers: %+v", servers)
			}
			dual, err := h.PrepareDualStack(DualStackRequest{SkipDial: true})
			if err != nil {
				t.Fatal(err)
			}
			defer dual.Close()
			if dual.options.Predict == nil {
				t.Fatal("missing dual-stack prediction")
			}
			prediction, err := dual.options.Predict(netip.MustParseAddr("192.0.2.2"), 443)
			if err != nil || !prediction.Exact || prediction.MatchedIndex != 0 || prediction.Outbound != "proxy" {
				t.Fatalf("dual-stack: %+v, %v", prediction, err)
			}
			after, err := h.configManager.GetConfigDocument()
			if err != nil || string(after.Raw) != raw {
				t.Fatal("probe changed source document")
			}
		})
	}
}

func TestProbeUnknownConditionDoesNotBecomeCatchAll(t *testing.T) {
	for _, first := range []string{
		`{"future_match":true,"outbound":"false-positive"}`,
		`{"type":"logical","mode":"and","rules":[{"future_match":true}],"outbound":"false-positive"}`,
		`{"rule_set":"unsupported","outbound":"false-positive"}`,
	} {
		h := probeService(t, fmt.Sprintf(`{"route":{"rule_set":[{"type":"inline","tag":"unsupported","rules":[{"future_match":true}]}],"rules":[%s,{"domain":"test.example","outbound":"correct"}]}}`, first))
		value, err := h.ProbeRoute(context.Background(), RouteProbeRequest{Destination: "test.example"})
		if err != nil {
			t.Fatal(err)
		}
		r := value.(*route.Result)
		if r.Exact || r.MatchedIndex != 1 || r.Rules[0].State != route.MatchStateUnevaluated || r.Outbound != "correct" {
			t.Fatalf("%s: %+v", first, r)
		}
	}
}

func TestDelayOnlyRouteOptionsKeepsMatching(t *testing.T) {
	for _, rule := range []string{
		`{"action":"route-options","domain":"test.example","fallback_delay":"300ms"}`,
		`{"type":"logical","mode":"and","rules":[{"domain":"test.example"}],"action":"route-options","fallback_delay":"5s"}`,
	} {
		h := probeService(t, `{"route":{"rules":[`+rule+`,{"domain":"test.example","outbound":"next"}]}}`)
		value, err := h.ProbeRoute(context.Background(), RouteProbeRequest{Destination: "test.example"})
		if err != nil {
			t.Fatal(err)
		}
		got := value.(*route.Result)
		if !got.Exact || got.MatchedIndex != 1 || got.Rules[0].Action != "route-options" || got.Rules[0].Terminal || got.Rules[0].State != route.MatchStateMatched {
			t.Fatalf("delay projection: %+v", got)
		}
	}
}

func TestProbeSnapshotDetectsChangesAndPreservesLocalTemplate(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "second.json"), []byte(`{"version":3,"rules":[{"domain":"second.example"}]}`), 0600); err != nil {
		t.Fatal(err)
	}
	raw := fmt.Sprintf(`{"route":{"rule_set":[{"type":"local","path":%q,"tag":["first","second"]}]},"dns":{"rules":[{"rule_set":"second","server":"local"}]}}`, filepath.Join(dir, "{tag}.json"))
	h := probeService(t, raw)
	run, err := h.PrepareDNS(DNSProbeRequest{Domain: "second.example"})
	if err != nil {
		t.Fatal(err)
	}
	defer run.Close()
	if !run.options.RevisionUnchanged() {
		t.Fatal("new snapshot flagged as stale")
	}
	if err := os.WriteFile(h.configManager.GetConfigPath(), []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if run.options.RevisionUnchanged() {
		t.Fatal("change not detected")
	}
	got, err := run.Run()
	if err != nil || !got.Attribution.Exact || got.Attribution.Server != "local" {
		t.Fatalf("snapshot lost: %+v %v", got, err)
	}
}
