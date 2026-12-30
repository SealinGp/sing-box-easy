package dependency

import (
	"bytes"
	"errors"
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

// Recognized values that merely look like a tag are not references. An inbound
// named after its own listen address used to be impossible to delete.
func TestRecognizedValuesAreNotReferences(t *testing.T) {
	const tag = "192.0.2.1"
	for name, rest := range map[string]string{
		"listen":     `"inbounds":[INBOUND{"tag":"other","type":"shadowsocks","listen":"192.0.2.1","method":"m","password":"192.0.2.1"}]`,
		"user name":  `"inbounds":[INBOUND{"tag":"other","type":"vless","users":[{"name":"192.0.2.1","uuid":"u"}]}]`,
		"sni":        `"inbounds":[INBOUND{"tag":"other","tls":{"server_name":"192.0.2.1","reality":{"handshake":{"server":"192.0.2.1"},"short_id":["192.0.2.1"]}}}]`,
		"server":     `"inbounds":[INBOUND{"tag":"other"}],"outbounds":[{"tag":"node","type":"trojan","server":"192.0.2.1"}]`,
		"dns server": `"inbounds":[INBOUND{"tag":"other"}],"dns":{"servers":[{"tag":"d","type":"udp","server":"192.0.2.1"}]}`,
		"matcher":    `"inbounds":[INBOUND{"tag":"other"}],"route":{"rules":[{"type":"logical","rules":[{"domain":["192.0.2.1"],"auth_user":"192.0.2.1"}]}]}`,
		"controller": `"inbounds":[INBOUND{"tag":"other"}],"experimental":{"clash_api":{"external_controller":"192.0.2.1"}}`,
	} {
		before := "{" + strings.Replace(rest, "INBOUND", `{"tag":"`+tag+`","listen":"192.0.2.1"},`, 1) + "}"
		after := "{" + strings.Replace(rest, "INBOUND", "", 1) + "}"
		if err := Check([]byte(before), []byte(after)); err != nil {
			t.Errorf("%s: delete refused: %v", name, err)
		}
		if _, err := graph(t, before).Rename(Key{Inbound, tag}, "renamed"); err != nil {
			t.Errorf("%s: rename refused: %v", name, err)
		}
	}
}

func TestReviewErrorLocatesProblemsWithoutLeakingKeys(t *testing.T) {
	before := []byte(`{"inbounds":[{"tag":"gone"},{"tag":"kept","future":{"s3cret":"gone"}}],"route":{"rules":[{"inbound":["gone"]}]}}`)
	after := []byte(`{"inbounds":[{"tag":"kept","future":{"s3cret":"gone"}}],"route":{"rules":[{"inbound":["gone"]}]}}`)
	var review *ReviewError
	if err := Check(before, after); !errors.As(err, &review) {
		t.Fatalf("err = %v", err)
	}
	if strings.Contains(review.Error(), "s3cret") {
		t.Fatalf("leaked an extension key: %v", review)
	}
	got := map[string]Problem{}
	for _, p := range review.Problems {
		got[p.Kind] = p
	}
	if p := got[ProblemMissing]; p.Where != "route.rules[0].inbound[0]" || p.Target != (Key{Inbound, "gone"}) {
		t.Errorf("missing = %+v", p)
	}
	if p := got[ProblemUnrecognized]; p.Where != "inbounds[0]" || p.Target.Tag != "gone" {
		t.Errorf("unrecognized = %+v", p)
	}
}

// Traffic accepted by an endpoint carries the endpoint's tag as its inbound.
func TestEndpointSatisfiesInboundMatcher(t *testing.T) {
	before := []byte(`{"endpoints":[{"tag":"wg","type":"wireguard"}],"outbounds":[{"tag":"direct"}]}`)
	after := []byte(`{"endpoints":[{"tag":"wg","type":"wireguard"}],"outbounds":[{"tag":"direct"}],"route":{"rules":[{"inbound":["wg"],"outbound":"direct"}]}}`)
	if err := Check(before, after); err != nil {
		t.Fatal(err)
	}
	wrong := bytes.Replace(after, []byte(`"inbound":["wg"]`), []byte(`"inbound":["direct"]`), 1)
	if err := Check(before, wrong); err == nil {
		t.Fatal("an outbound is not an inbound")
	}
}
