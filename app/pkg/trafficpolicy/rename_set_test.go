package trafficpolicy

import "testing"

func TestRenameRuleSetPreservesOwnershipAndOtherNamespaces(t *testing.T) {
	raw := []byte(`{"route":{"rule_set":[{"type":"local","tag":"a","path":"a.json"}],"rules":[{"rule_set":"a","outbound":"a"}]},"dns":{"rules":[{"type":"logical","rules":[{"rule_set":["a","aa"]}],"server":"a"}]},"inbounds":[{"type":"tun","route_address_set":"a","route_exclude_address_set":["a"]}]}`)
	doc, _ := decode(raw)
	state := State{Policies: []Policy{{ID: "p", Name: "p", Conditions: []Condition{{Kind: "rule_set", Values: []string{"a"}}, {Kind: "domain", Values: []string{"a"}}}, RouteOnlySets: []string{"a"}, DNSMatch: Rule{"rule_set": "a"}, Route: rules(doc, "route"), DNS: rules(doc, "dns")}}}
	plan, err := build(raw, state, Command{Action: "rename_rule_set", ID: "a", Replacement: "b"})
	if err != nil {
		t.Fatal(err)
	}
	next, _ := decode(plan.document)
	p := plan.state.Policies[0]
	if p.Conditions[0].Values[0] != "b" || p.Conditions[1].Values[0] != "a" || p.RouteOnlySets[0] != "b" || p.DNSMatch["rule_set"] != "b" || policyStatus(p, next) != "synced" {
		t.Fatalf("wrong policy: %+v", p)
	}
	expect := []byte(`{"route":{"rule_set":[{"type":"local","tag":"b","path":"a.json"}],"rules":[{"rule_set":"b","outbound":"a"}]},"dns":{"rules":[{"type":"logical","rules":[{"rule_set":["b","aa"]}],"server":"a"}]},"inbounds":[{"type":"tun","route_address_set":"b","route_exclude_address_set":["b"]}]}`)
	want, _ := decode(expect)
	if hash(next) != hash(want) {
		t.Fatalf("wrong config: %s", plan.document)
	}
	for _, cmd := range []Command{{ID: "a", Replacement: "b"}, {ID: "missing", Replacement: "new"}, {ID: "b", Replacement: "  "}} {
		cmd.Action = "rename_rule_set"
		if _, err := build(plan.document, plan.state, cmd); err == nil {
			t.Fatalf("accepted %+v", cmd)
		}
	}
}
