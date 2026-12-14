package dependency

import (
	"bytes"
	"strings"
	"testing"
)

func graph(t *testing.T, raw string) *Graph {
	t.Helper()
	root, err := Decode([]byte(raw))
	if err != nil {
		t.Fatal(err)
	}
	return Index(root)
}

func TestRenameTypedConsumers(t *testing.T) {
	raw := `{
 "inbounds":[{"tag":"edge","type":"mixed"},{"tag":"entry","detour":"edge"}],
 "outbounds":[{"tag":"edge","type":"direct"},{"tag":"choice","type":"selector","outbounds":["edge"],"default":"edge"},{"tag":"outer","detour":"choice","domain_resolver":{"server":"edge"}}],
 "dns":{"servers":[{"tag":"edge","type":"local"},{"tag":"remote","domain_resolver":"edge","detour":"edge"}],
 "rules":[{"type":"logical","rules":[{"inbound":["edge"],"outbound":"edge"}],"server":"edge"}]},
 "route":{"rules":[{"inbound":"edge","outbound":"choice"},{"action":"resolve","server":"edge"}],"default_domain_resolver":"edge","rule_set":[{"tag":["east","west"],"type":"remote","http_client":"client"}]},
 "http_clients":[{"tag":"client","detour":"edge"}],
 "future":9007199254740999}`
	for _, tc := range []struct {
		kind     string
		explicit int
	}{{Outbound, 6}, {Inbound, 3}, {DNS, 6}} {
		k := Key{tc.kind, "edge"}
		g := graph(t, raw)
		if len(g.issues) > 0 {
			t.Fatal(g.issues)
		}
		consumers := g.Consumers(k)
		if tc.kind == Outbound && len(consumers) <= len(g.References(k)) {
			t.Fatal("missing indirect consumers")
		}
		updated, err := g.Rename(k, "new")
		if err != nil {
			t.Fatal(err)
		}
		next := graph(t, string(updated))
		if !bytes.Contains(updated, []byte("9007199254740999")) || len(next.issues) > 0 || next.Has(k) || !next.Has(Key{tc.kind, "new"}) || len(next.References(k)) > 0 {
			t.Fatalf("%s: %s", tc.kind, updated)
		}
		if n := bytes.Count(updated, []byte(`"new"`)); n != tc.explicit+1 {
			t.Fatalf("%s rewrote %d values", tc.kind, n)
		}
	}
}

func TestBlockUnsafeChanges(t *testing.T) {
	before := []byte(`{"outbounds":[{"tag":"first"},{"tag":"second"}]}`)
	for _, tc := range []struct{ candidate, reason string }{
		{`{"outbounds":[{"tag":"second"}]}`, "implicit default"},
		{`{"outbounds":[{"tag":"first","detour":"second"},{"tag":"second","detour":"first"}]}`, "cycle"},
		{`{"outbounds":[{"tag":"first"},{"tag":"first"}]}`, "duplicate"},
		{`{"outbounds":[{"tag":"first"}],"route":{"rules":[{"rules":[{"outbound":"second"}]}]}}`, "missing outbound"},
		{`{"outbounds":[{"tag":"first"}],"extension":{"type":"second"}}`, "unrecognized field"},
		{`{"dns":{"rules":[{"match_response":"result"},{"action":"evaluate","tag":"result"}]}}`, "earlier DNS evaluation"},
		{`{"outbounds":[{"tag":"first","type":"selector","outbounds":["second"],"default":"other"},{"tag":"second"}]}`, "selector default"},
	} {
		if err := Check(before, []byte(tc.candidate)); err == nil || !strings.Contains(err.Error(), tc.reason) {
			t.Errorf("%s: %v", tc.reason, err)
		}
	}
	if err := Check([]byte(`{"route":{"final":"unknown"}}`), []byte(`{"route":{"final":"unknown"},"log":{"level":"info"}}`)); err != nil {
		t.Fatal(err)
	}
	if _, err := Decode([]byte(`{"dns":{"final":"a","final":"b"}}`)); err == nil {
		t.Fatal("duplicate accepted")
	}
}

func TestInheritedClientAndTemplateConsumers(t *testing.T) {
	g := graph(t, `{"outbounds":[{"tag":"relay"}],"http_clients":[{"tag":"web","detour":"relay"}],
 "route":{"rule_set":[{"tag":["asia","west"],"type":"remote"}],"rules":[{"rule_set":"asia"}]},
 "inbounds":[{"type":"tun","tag":"vpn","route_address_set":["west"]}],
 "ntp":{"detour":"relay"},"experimental":{"v2ray_api":{"stats":{"outbounds":["relay"]}}}}`)
	paths := map[string]bool{}
	for _, r := range g.Consumers(Key{Outbound, "relay"}) {
		paths[r.Path] = true
	}
	for _, path := range []string{"route.rule_set[0].http_client", "route.rules[0].rule_set", "inbounds[0].route_address_set[0]", "ntp.detour", "experimental.v2ray_api.stats.outbounds[0]"} {
		if !paths[path] {
			t.Errorf("missing %s in %v", path, paths)
		}
	}
}

func TestAnonymousEvaluationAndDuplicateTag(t *testing.T) {
	if err := Check([]byte(`{}`), []byte(`{"dns":{"rules":[{"action":"evaluate","tag":"named"},{"action":"respond"}]}}`)); err == nil {
		t.Fatal("named evaluation cannot supply an anonymous response")
	}
	if err := Check([]byte(`{}`), []byte(`{"dns":{"rules":[{"action":"evaluate"},{"action":"respond"}]}}`)); err != nil {
		t.Fatal(err)
	}
	g := graph(t, `{"inbounds":[{"tag":"x"},{"tag":"x"}]}`)
	if _, err := g.Rename(Key{Inbound, "x"}, "y"); err == nil {
		t.Fatal("ambiguous rename")
	}
}
