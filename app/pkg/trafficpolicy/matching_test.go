package trafficpolicy

import (
	"encoding/json"
	"testing"
)

func TestDNSProjectionAndSectionOwnership(t *testing.T) {
	s, m, _ := setup(t)
	sets := []Rule{{"tag": "misleading-geosite", "type": "inline", "rules": []Rule{{"ip_cidr": []string{"10.0.0.0/8"}}}}, {"tag": "misleading-geoip", "type": "inline", "rules": []Rule{{"domain_suffix": []string{"example.com"}}}}}
	err := m.UpdateConfigSection(ctx, "route", func(json.RawMessage) (json.RawMessage, error) {
		return encoded(Rule{"rule_set": sets, "rules": []Rule{}}), nil
	})
	if err != nil {
		t.Fatal(err)
	}
	p := Policy{Name: "Split", GroupID: addGroup(t, s, "Overseas").ID, Outbound: "direct", Mode: "or", Conditions: []Condition{{Kind: "rule_set", Values: []string{"misleading-geosite", "misleading-geoip"}}}}
	saved := apply(t, s, Command{Action: "save_policy", Policy: &p}).Command.Policy
	for _, i := range []int{0, 1, 4} {
		if hash(saved.DNS[i]["rule_set"]) != hash([]string{"misleading-geoip"}) {
			t.Fatalf("DNS matcher: %v", saved.DNS[i])
		}
	}
	if hash(saved.Route[0]["rule_set"]) != hash(p.Conditions[0].Values) {
		t.Fatal("lost IP routing")
	}
	err = m.UpdateConfigSection(ctx, "dns", func(raw json.RawMessage) (json.RawMessage, error) {
		var d Rule
		if err := json.Unmarshal(raw, &d); err != nil {
			return nil, err
		}
		d["rules"] = array(d["rules"])[1:]
		return encoded(d), nil
	})
	if err == nil {
		t.Fatal("structured editor removed an owned DNS rule")
	}
	doc, _ := m.GetConfigDocument()
	changed, _ := decode(doc.Raw)
	rules(changed, "route")[0]["rule_set"] = []string{"misleading-geoip"}
	if err := m.SaveRawConfig(ctx, encoded(changed)); err != nil {
		t.Fatal(err)
	}
	plan := apply(t, s, Command{Action: "repair_policy", ID: saved.ID, RouteSelection: &Selection{Start: 0, Count: 1}})
	if len(plan.state.Policies) != 1 || hash(plan.state.Policies[0].Route) != hash(saved.Route) {
		t.Fatal("repair lost policy")
	}
	snap, _ := s.Snapshot(ctx)
	if snap.Policies[0].Status != "synced" {
		t.Fatal("repair did not restore both representations")
	}
}

func TestImportParallelWithoutChangingExecution(t *testing.T) {
	s, m, _ := setup(t)
	members := []Rule{
		{"action": "evaluate", "tag": "first", "server": "a", "domain_suffix": []string{"example.com"}},
		{"action": "evaluate", "tag": "unrelated-name", "server": "b", "domain_suffix": []string{"example.com"}},
		{"action": "respond", "match_response": "unrelated-name", "response_rcode": "NOERROR", "race": true},
		{"action": "respond", "match_response": "first", "response_rcode": "NOERROR", "race": true},
	}
	doc, _ := m.GetConfigDocument()
	d, _ := decode(doc.Raw)
	putRules(d, "dns", members)
	if err := m.SaveRawConfig(ctx, encoded(d)); err != nil {
		t.Fatal(err)
	}
	plan := apply(t, s, Command{Action: "import_dns", SourceDNS: members, Group: &Group{Name: "Parallel"}})
	if hash(plan.Before) != hash(plan.After) {
		t.Fatal("import altered rule order or tags")
	}
	p := plan.state.Policies[0]
	p.DNSMatch["domain_suffix"] = []string{"another.test"}
	applied := apply(t, s, Command{Action: "save_policy", Policy: &p})
	if len(rules(applied.After, "route")) != 0 {
		t.Fatal("DNS import created traffic rules")
	}
	for _, r := range rules(applied.After, "dns")[:2] {
		if hash(r["domain_suffix"]) != hash([]string{"another.test"}) || r["timeout"] != nil {
			t.Fatal("group edit changed timeout or missed a member")
		}
	}
}

func TestCandidateFingerprintAndLegacyRepair(t *testing.T) {
	s, m, _ := setup(t)
	g := addGroup(t, s, "Google DNS")
	doc, _ := m.GetConfigDocument()
	d, _ := decode(doc.Raw)
	section(d, "route")["rule_set"] = []Rule{{"type": "inline", "tag": "telegram-ip", "rules": []Rule{{"ip_cidr": "10.0.0.0/8"}}}}
	if err := m.SaveRawConfig(ctx, encoded(d)); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"one", "two"} {
		policy := Policy{Name: name, GroupID: g.ID, Outbound: "direct", Mode: "or", Conditions: []Condition{{Kind: "domain", Values: []string{name + ".test"}}, {Kind: "rule_set", Values: []string{"telegram-ip"}}}}
		apply(t, s, Command{Action: "save_policy", Policy: &policy})
	}
	// Replicate a legacy database whose stored members match the old generator.
	doc, _ = m.GetConfigDocument()
	d, _ = decode(doc.Raw)
	state, _ := s.load(doc.Raw)
	for i := range state.Policies {
		p := &state.Policies[i]
		pos := locate(rules(d, "dns"), p.DNS)
		for j, member := range p.DNS {
			if member["action"] == "respond" {
				continue
			}
			delete(member, "domain")
			member["type"] = "logical"
			member["mode"] = "or"
			member["rules"] = []Rule{{"domain": []string{p.Name + ".test"}}, {"rule_set": []string{"telegram-ip"}}}
			rules(d, "dns")[pos+j]["type"] = "logical"
			all := rules(d, "dns")
			all[pos+j] = member
			putRules(d, "dns", all)
		}
	}
	if err := m.SaveRawConfig(ctx, encoded(d)); err != nil {
		t.Fatal(err)
	}
	rec, _ := s.record()
	rec.State = string(encoded(state))
	if err := s.write(rec); err != nil {
		t.Fatal(err)
	}
	snap, _ := s.Snapshot(ctx)
	if len(snap.DNSRepairs) != 2 {
		t.Fatalf("repairs %v", snap.DNSRepairs)
	}
	plan, err := s.Plan(ctx, Command{Action: "normalize_dns"})
	if err != nil {
		t.Fatal(err)
	}
	changed := plan.Command
	changed.CandidateHash = "different"
	if err = s.Commit(ctx, changed); err == nil {
		t.Fatal("accepted unreviewed candidate")
	}
	if err = s.Commit(ctx, plan.Command); err != nil {
		t.Fatal(err)
	}
	snap, _ = s.Snapshot(ctx)
	if len(snap.DNSRepairs) != 0 || len(snap.Policies) != 2 {
		t.Fatal("incomplete migration")
	}
	for _, p := range snap.Policies {
		if p.Status != "synced" {
			t.Fatal("migration split policy")
		}
	}
	if hash(plan.Before["route"]) != hash(plan.After["route"]) {
		t.Fatal("DNS migration altered routes")
	}
}
