package trafficpolicy

import (
	"encoding/json"
	"testing"
)

func TestDNSDefault(t *testing.T) {
	for _, tt := range []struct {
		name, raw string
		want      DNSDefault
	}{
		{"explicit", `{"servers":[{"type":"local"},{"tag":"abroad","type":"https","detour":"proxy","password":"hidden"}],"final":"abroad"}`, DNSDefault{"final", "abroad", "https", "proxy"}},
		{"legacy final", `{"servers":[{"type":"local"},{"tag":"abroad","address":"tls://1.1.1.1","detour":"proxy"}],"final":"abroad"}`, DNSDefault{"final", "abroad", "tls", "proxy"}},
		{"legacy first", `{"servers":[{"address":"8.8.8.8"},{"type":"local"}]}`, DNSDefault{"first", "0", "udp", ""}},
		{"legacy type", `{"servers":[{"type":"legacy","tag":"system","address":"local"}]}`, DNSDefault{"first", "system", "local", ""}},
		{"legacy fakeip", `{"servers":[{"address":"fakeip"}]}`, DNSDefault{Source: "invalid"}},
		{"legacy rcode only", `{"servers":[{"tag":"block","address":"rcode://success"}]}`, DNSDefault{"local", "local", "local", ""}},
		{"legacy rcode selected", `{"servers":[{"tag":"block","address":"rcode://success"}],"final":"block"}`, DNSDefault{Source: "invalid", Tag: "block"}},
		{"legacy rcode before first", `{"servers":[{"tag":"block","address":"rcode://success"},{"address":"8.8.8.8"}]}`, DNSDefault{"first", "0", "udp", ""}},
		{"legacy rcode before numeric final", `{"servers":[{"tag":"block","address":"rcode://success"},{"address":"8.8.8.8"},{"address":"tls://1.1.1.1"}],"final":"1"}`, DNSDefault{"final", "1", "tls", ""}},
		{"legacy dhcp ignores detour", `{"servers":[{"address":"dhcp://auto","detour":"proxy"}]}`, DNSDefault{"first", "0", "dhcp", ""}},
		{"legacy missing address", `{"servers":[{"tag":"bad"}]}`, DNSDefault{Source: "invalid"}},
		{"legacy invalid address", `{"servers":[{"address":"tls://"}]}`, DNSDefault{Source: "invalid"}},
		{"legacy invalid scheme", `{"servers":[{"address":"invalid://example.com"}]}`, DNSDefault{Source: "invalid"}},
		{"first unnamed", `{"servers":[{"type":"local"},{"type":"udp","tag":"other"}]}`, DNSDefault{"first", "0", "local", ""}},
		{"numeric tag", `{"servers":[{"type":"local"},{"type":"tls"}],"final":"1"}`, DNSDefault{"final", "1", "tls", ""}},
		{"implicit local", `{}`, DNSDefault{"local", "local", "local", ""}},
		{"missing", `{"servers":[{"type":"local"}],"final":"missing"}`, DNSDefault{Source: "invalid", Tag: "missing"}},
		{"ambiguous", `{"servers":[{"type":"local","tag":"x"},{"type":"udp","tag":"x"}]}`, DNSDefault{Source: "invalid"}},
		{"fakeip", `{"servers":[{"type":"fakeip","tag":"fake"},{"type":"local"}]}`, DNSDefault{Source: "invalid"}},
		{"invalid servers", `{"servers":"bad"}`, DNSDefault{Source: "invalid"}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			d, err := decode([]byte(tt.raw))
			if err != nil {
				t.Fatal(err)
			}
			if got := dnsResolvers(d).defaultResolver; got != tt.want {
				t.Fatalf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}
func TestSnapshotDefaultResolver(t *testing.T) {
	s, _, _ := setup(t)
	snap, err := s.Snapshot(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if snap.DNSDefault != (DNSDefault{"first", "a", "local", ""}) {
		t.Fatalf("got %+v", snap.DNSDefault)
	}
}

func TestRuleSetFallbackPreservesEarlierDedicatedDNS(t *testing.T) {
	raw := []byte(`{
		"outbounds":[{"type":"direct","tag":"direct"}],
		"route":{"rule_set":[{"type":"local","tag":"old","path":"old.json"},{"type":"local","tag":"new","path":"new.json"}]},
		"dns":{"servers":[{"tag":"default","type":"local"},{"tag":"dedicated","type":"local"}],"final":"default"}
	}`)
	first, err := build(raw, State{}, Command{Action: "save_policy", Policy: &Policy{
		Name: "Keep resolver", Outbound: "direct", Mode: "or", DNSServer: "dedicated", Timeout: 3, Fallback: "strict",
		Conditions: []Condition{{Kind: "rule_set", Values: []string{"old"}}},
	}})
	if err != nil {
		t.Fatal(err)
	}
	for _, skip := range []bool{false, true} {
		policy := *first.Command.Policy
		policy.Conditions = []Condition{{Kind: "rule_set", Values: []string{"old", "new"}}}
		if skip {
			policy.RouteOnlySets = []string{"new"}
		}
		next, err := build(first.document, first.state, Command{Action: "save_policy", Policy: &policy})
		if err != nil {
			t.Fatal(err)
		}
		result := next.Command.Policy
		if hash(result.Route[0]["rule_set"]) != hash([]string{"old", "new"}) {
			t.Fatal("missing routing alternative")
		}
		if skip {
			if hash(result.DNS) != hash(first.Command.Policy.DNS) {
				t.Fatal("a new route-only alternative changed existing DNS")
			}
		} else if hash(result.DNS[0]["rule_set"]) != hash([]string{"old", "new"}) || result.DNS[0]["server"] != "dedicated" {
			t.Fatalf("failed to inherit resolver: %+v", result.DNS)
		}
	}
}

func TestLegacyRcodeIsAnAnswerNotAResolver(t *testing.T) {
	s, m, _ := setup(t)
	err := m.UpdateConfigSection(ctx, "dns", func(json.RawMessage) (json.RawMessage, error) {
		return json.RawMessage(`{
			"servers":[
				{"tag":"blocked","address":"rcode://refused"},
				{"tag":"empty","address":"rcode://success"},
				{"tag":"normal","address":"8.8.8.8"}
			],
			"final":"normal",
			"rules":[{"action":"route","server":"blocked"}]
		}`), nil
	})
	if err != nil {
		t.Fatal(err)
	}
	got, err := s.Snapshot(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Servers) != 1 || got.Servers[0] != "normal" || len(got.DNSPaths) != 1 || got.DNSDefault.Tag != "normal" {
		t.Fatalf("invalid resolver catalog: %+v", got)
	}
	if got.DNSRcodes["blocked"] != "REFUSED" || got.DNSRcodes["empty"] != "NOERROR" {
		t.Fatalf("missing predefined responses: %+v", got.DNSRcodes)
	}
	if len(got.DNSRules) != 1 || got.DNSRules[0]["server"] != "blocked" || got.DNSRules[0]["action"] != "route" {
		t.Fatal("rewrote the source rule used for ownership checks")
	}
	_, err = s.Plan(ctx, Command{Action: "save_group", Group: &Group{
		Name: "invalid", Servers: []string{"normal", "blocked"}, Timeout: 3, Fallback: "strict",
	}})
	if err == nil {
		t.Fatal("allowed legacy response in a resolver group")
	}
}

func TestRawResolverReplacedByLegacyResponse(t *testing.T) {
	s, m, _ := setup(t)
	addPolicy(t, s, addGroup(t, s, "Group"))
	doc, err := m.GetConfigDocument()
	if err != nil {
		t.Fatal(err)
	}
	d, err := decode(doc.Raw)
	if err != nil {
		t.Fatal(err)
	}
	array(section(d, "dns")["servers"])[0] = Rule{"tag": "a", "address": "rcode://refused"}
	candidate := encoded(d)
	affected, err := s.Impact(ctx, candidate)
	if err != nil || len(affected) != 1 || affected[0].Status != "missing_dependency" {
		t.Fatalf("unchanged tag hid the missing resolver: %+v, %v", affected, err)
	}
	if err := s.SaveRaw(ctx, candidate, ""); err == nil {
		t.Fatal("saved an unreviewed resolver change")
	}
}
