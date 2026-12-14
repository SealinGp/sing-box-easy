package openwrtnet

import (
	"testing"
)

func TestLegacyTakeoverMigratesAndRestoresOptions(t *testing.T) {
	h := &fakeHost{dnsServer: "127.0.0.1#5333", dnsOptions: "dhcp.main=dnsmasq\ndhcp.main.cachesize='1000'"}
	m := newTestManager(t, h)
	if err := m.saveState(state{DNSChanged: true, PriorServers: []string{"1.1.1.1"}}); err != nil {
		t.Fatal(err)
	}
	if err := m.Apply(fullPlan); err != nil {
		t.Fatal(err)
	}
	for _, cmd := range []string{"set " + dnsSection + ".cachesize=0", "set " + dnsSection + ".noresolv=1"} {
		if !h.ran(cmd) {
			t.Fatal(h.calls)
		}
	}
	h.dnsOptions = "dhcp.main=dnsmasq\ndhcp.main.cachesize='0'\ndhcp.main.noresolv='1'"
	h.calls = nil
	if err := m.Apply(fullPlan); err != nil {
		t.Fatal(err)
	}
	if h.ran("dnsmasq restart") {
		t.Fatal("redundant restart")
	}
	h.failOn = "dnsmasq restart"
	if err := m.Apply(Plan{}); err == nil {
		t.Fatal("missed failure")
	}
	h.failOn = ""
	if err := m.Revert(); err != nil {
		t.Fatal(err)
	}
	for _, cmd := range []string{"set " + dnsSection + ".cachesize=1000", "delete " + dnsSection + ".noresolv", "add_list " + dnsSection + ".server=1.1.1.1"} {
		if !h.ran(cmd) {
			t.Fatal(h.calls)
		}
	}
}

func TestDNSOptionsRequireTakeoverAndPreserveDNSSEC(t *testing.T) {
	h := &fakeHost{dnsOptions: dnsSection + "=dnsmasq\n" + dnsSection + ".dnssec='1'"}
	m := newTestManager(t, h)
	if err := m.Apply(Plan{TunInterface: "tun0"}); err != nil {
		t.Fatal(err)
	}
	if h.ran(dnsSection) {
		t.Fatal(h.calls)
	}
	if err := m.Apply(fullPlan); err != nil {
		t.Fatal(err)
	}
	if h.ran("set " + dnsSection + ".cachesize") {
		t.Fatal("DNSSEC needs cache")
	}
}

func TestRetryDNSCommitAfterRestartFailure(t *testing.T) {
	h := &fakeHost{dnsServer: "1.1.1.1", dnsOptions: dnsSection + "=dnsmasq", failOn: "dnsmasq restart"}
	m := newTestManager(t, h)
	if err := m.Apply(fullPlan); err == nil {
		t.Fatal("expected failure")
	}
	h.dnsServer = fullPlan.DNSUpstream()
	h.dnsOptions = dnsSection + "=dnsmasq\n" + dnsSection + ".cachesize='0'\n" + dnsSection + ".noresolv='1'"
	h.calls = nil
	h.failOn = ""
	if err := m.Apply(fullPlan); err != nil {
		t.Fatal(err)
	}
	if !h.ran("dnsmasq restart") {
		t.Fatal("restart was not retried")
	}
}
