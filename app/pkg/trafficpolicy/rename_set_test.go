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

func TestEditAndRenameRuleSetCommitsDefinitionAndReferencesTogether(t *testing.T) {
	s, manager, core := setup(t)
	initial := []byte(`{"outbounds":[{"type":"direct","tag":"direct"}],"route":{"rule_set":[{"tag":"a","type":"remote","url":"https://old.test/set","format":"binary"}],"rules":[{"rule_set":"a","outbound":"direct"}]},"dns":{"final":"local","servers":[{"type":"local","tag":"local"}],"rules":[{"rule_set":"a","server":"local"}]}}`)
	if err := s.SaveRaw(ctx, initial, ""); err != nil {
		t.Fatal(err)
	}
	before := Rule{"tag": "a", "type": "remote", "url": "https://old.test/set", "format": "binary"}
	after := Rule{"tag": "b", "type": "local", "path": "rules.srs", "format": "binary"}
	cmd := Command{Action: "edit_and_rename_rule_set", RuleSetEdit: &RuleSetEdit{Before: before, After: after}}
	plan, err := s.Plan(ctx, cmd)
	if err != nil {
		t.Fatal(err)
	}
	core.fail = true
	if err := s.Commit(ctx, plan.Command); err == nil {
		t.Fatal("invalid candidate was saved")
	}
	saved, err := manager.GetConfigDocument()
	if err != nil {
		t.Fatal(err)
	}
	prev, _ := decode(initial)
	got, _ := decode(saved.Raw)
	if hash(prev) != hash(got) {
		t.Fatal("failed commit changed configuration")
	}
	core.fail = false
	stale := Command{Action: cmd.Action, RuleSetEdit: &RuleSetEdit{Before: Rule{"tag": "a", "url": "outdated"}, After: after}}
	if _, err := s.Plan(ctx, stale); err == nil {
		t.Fatal("accepted an obsolete editor draft")
	}
	apply(t, s, cmd)
	saved, err = manager.GetConfigDocument()
	if err != nil {
		t.Fatal(err)
	}
	got, _ = decode(saved.Raw)
	if hash(array(section(got, "route")["rule_set"])[0]) != hash(after) ||
		rules(got, "route")[0]["rule_set"] != "b" || rules(got, "dns")[0]["rule_set"] != "b" {
		t.Fatalf("incomplete edit: %s", saved.Raw)
	}
	if err := s.Commit(ctx, plan.Command); err == nil {
		t.Fatal("accepted a stale commit")
	}
}
