package trafficpolicy

import "fmt"

// repair replaces only user-selected ranges from the exact preview revision.
// Other policies' saved members cannot be claimed, even if an index is stale.
func (draft *planDraft) repair(c *Command) error {
	i := draft.findPolicy(c.ID)
	if i < 0 {
		return fmt.Errorf("policy not found")
	}
	p := draft.state.Policies[i]
	for _, part := range []struct {
		name      string
		members   []Rule
		selection *Selection
		index     *int
	}{
		{"dns", p.DNS, c.DNSSelection, &p.DNSIndex}, {"route", p.Route, c.RouteSelection, &p.RouteIndex},
	} {
		if len(part.members) == 0 {
			continue
		}
		all := rules(draft.document, part.name)
		start := locate(all, part.members)
		if start >= 0 {
			*part.index = start
			continue
		}
		sel := part.selection
		if sel == nil || sel.Start < 0 || sel.Count < 0 || sel.Start > len(all) || sel.Count > len(all)-sel.Start {
			return fmt.Errorf("select the affected %s rules to restore", part.name)
		}
		for _, other := range draft.state.Policies {
			if other.ID == p.ID {
				continue
			}
			members := other.Route
			if part.name == "dns" {
				members = other.DNS
			}
			for _, r := range all[sel.Start : sel.Start+sel.Count] {
				for _, m := range members {
					if hash(r) == hash(m) {
						return fmt.Errorf("selection contains rules managed by %s", other.Name)
					}
				}
			}
		}
		next := append([]Rule{}, all[:sel.Start]...)
		next = append(next, part.members...)
		next = append(next, all[sel.Start+sel.Count:]...)
		putRules(draft.document, part.name, next)
		*part.index = sel.Start
	}
	if policyStatus(p, draft.document) != "synced" {
		return fmt.Errorf("restored rules would have ambiguous ownership")
	}
	draft.state.Policies[i] = p
	draft.plan.Affected = append(draft.plan.Affected, p.Name)
	return nil
}
