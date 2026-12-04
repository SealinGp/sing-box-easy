package sections

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestAddSecondDNSWithInstalledCore(t *testing.T) {
	binary := os.Getenv("SBE_TEST_CORE")
	if binary == "" {
		t.Skip("set SBE_TEST_CORE for released-core integration")
	}
	path := filepath.Join(t.TempDir(), "config.json")
	original := []byte(`{"dns":{"servers":[{"type":"tls","tag":"google","server":"8.8.8.8"}]},"outbounds":[{"type":"direct"}],"route":{"rules":[{"port":53,"action":"hijack-dns"}]}}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	service := New(config.NewManager(path, binary, ""))
	if _, err := service.AddDNSServer(context.Background(), []byte(`{"tag":"us-1","type":"udp","server":"7.7.7.7"}`)); err != nil {
		t.Fatal(err)
	}
	saved, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var result map[string]json.RawMessage
	if err = json.Unmarshal(saved, &result); err != nil {
		t.Fatal(err)
	}
	if rawStringField(result["route"], "default_domain_resolver") != "google" {
		t.Fatal("implicit resolver not preserved")
	}
}

func TestSecondDNSValidationFailureKeepsResolverAndServers(t *testing.T) {
	binary := os.Getenv("SBE_TEST_CORE")
	if binary == "" {
		t.Skip("set SBE_TEST_CORE")
	}
	path := filepath.Join(t.TempDir(), "config.json")
	original := []byte(`{"dns":{"servers":[{"type":"tls","tag":"google","server":"8.8.8.8"}]},"outbounds":[{"type":"direct"}]}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	service := New(config.NewManager(path, binary, ""))
	if _, err := service.AddDNSServer(context.Background(), []byte(`{"tag":"bad","type":"udp","server":"7.7.7.7","invalid_option":true}`)); err == nil {
		t.Fatal("invalid config accepted")
	}
	actual, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(actual) != string(original) {
		t.Fatal("failed validation changed original config")
	}
}

func TestReplaceDNSPresetWithInstalledCore(t *testing.T) {
	binary := os.Getenv("SBE_TEST_CORE")
	if binary == "" {
		t.Skip("set SBE_TEST_CORE for released-core integration")
	}
	path := filepath.Join(t.TempDir(), "config.json")
	original := []byte(`{"outbounds":[{"type":"direct","tag":"direct"}],"dns":{"servers":[{"type":"local","tag":"old"}]},"route":{"default_domain_resolver":{"server":"old","strategy":"ipv4_only"}}}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	service := New(config.NewManager(path, binary, ""))
	dns := []byte(`{"servers":[{"type":"udp","tag":"bootstrap","server":"223.5.5.5"},{"type":"fakeip","tag":"fake","inet4_range":"198.18.0.0/15","inet6_range":"2001:2::/48"}],"final":"bootstrap"}`)
	if _, err := service.UpdateDNS(context.Background(), dns, "absent"); err == nil {
		t.Fatal("accepted stale fallback")
	}
	saved, err := os.ReadFile(path)
	if err != nil || string(saved) != string(original) {
		t.Fatal("failed preset changed the configuration")
	}
	if _, err = service.UpdateDNS(context.Background(), dns, "bootstrap"); err != nil {
		t.Fatal(err)
	}
	saved, err = os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var sections map[string]json.RawMessage
	if err := json.Unmarshal(saved, &sections); err != nil {
		t.Fatal(err)
	}
	route, err := readRawObjectSection(sections["route"], "route")
	if err != nil || rawStringField(route["default_domain_resolver"], "server") != "bootstrap" || rawStringField(route["default_domain_resolver"], "strategy") != "ipv4_only" {
		t.Fatalf("unexpected resolver %s: %v", route["default_domain_resolver"], err)
	}
}
