package trafficpolicy

import (
	"encoding/json"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestSavePolicyBindsReferencedRuleSetClassification(t *testing.T) {
	const ip = `{"version":3,"rules":[{"ip_cidr":["192.0.2.0/24"]}]}`
	const domain = `{"version":3,"rules":[{"domain":["changed.example"]}]}`
	for _, changed := range []string{"target", "other"} {
		t.Run(changed, func(t *testing.T) {
			s, m, _ := setup(t)
			write := func(tag, content string, existing bool) {
				t.Helper()
				var key string
				if existing {
					key = tag
				}
				file, err := m.ReadLocalRuleFile(key)
				if err != nil {
					t.Fatal(err)
				}
				_, err = m.WriteLocalRuleFile(ctx, config.LocalRuleWrite{
					Tag: tag, Existing: existing, Revision: file.Revision, Content: json.RawMessage(content),
				})
				if err != nil {
					t.Fatal(err)
				}
			}
			write("target", ip, false)
			write("other", ip, false)
			before, err := s.Snapshot(ctx)
			if err != nil || before.SetKinds["target"] != "ip" {
				t.Fatalf("expected IP set: %v, %v", before.SetKinds, err)
			}
			cmd := Command{Action: "save_policy", Revision: before.Revision, Policy: &Policy{
				Name: "Route", Outbound: "direct", Mode: "or",
				Conditions: []Condition{{Kind: "rule_set", Values: []string{"target"}}},
			}}
			plan, err := s.Plan(ctx, cmd)
			if err != nil {
				t.Fatal(err)
			}
			write(changed, domain, true)
			after, err := s.Snapshot(ctx)
			if err != nil || after.Revision != before.Revision || after.SetKinds[changed] != "domain" {
				t.Fatalf("expected only the file to change: %v, %v", after.SetKinds, err)
			}
			err = s.Commit(ctx, plan.Command)
			if changed == "other" {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if err == nil {
				t.Fatal("accepted an IP-only preview after the rule set gained domains")
			}
			unchanged, err := s.Snapshot(ctx)
			if err != nil || unchanged.Revision != before.Revision || len(unchanged.Policies) != 0 || len(unchanged.RouteRules) != 0 {
				t.Fatalf("failed commit mutated configuration: %+v, %v", unchanged, err)
			}
			// The file may also have changed between the editor reading its
			// snapshot and requesting its first preview.
			cmd.ExpectedSetKinds = map[string]string{"target": "ip"}
			if _, err := s.Plan(ctx, cmd); err == nil {
				t.Fatal("preview accepted a stale IP-only decision")
			}
			cmd.ExpectedSetKinds["target"] = "domain"
			apply(t, s, cmd)
		})
	}
}
