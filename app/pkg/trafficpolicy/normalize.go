package trafficpolicy

import "fmt"

func (draft *planDraft) setKinds() map[string]string {
	if draft.kinds == nil {
		draft.kinds = contentKinds(draft.document)
	}
	return draft.kinds
}

// Only migrate old, generated OR policies with a confirmed IP reference in the
// active DNS match. Native imports and user-specified DNS matches are preserved.
func hasLegacyIPMatch(p Policy, kinds map[string]string) bool {
	if p.Mode != "or" || p.DNSOnly || p.DNSMatch != nil || len(p.DNS) == 0 {
		return false
	}
	var containsIP func(Rule) bool
	containsIP = func(r Rule) bool {
		for _, value := range array(r["rule_set"]) {
			tag, _ := value.(string)
			if kinds[tag] == "ip" || kinds[tag] == "ip-source" {
				return true
			}
		}
		for _, v := range array(r["rules"]) {
			if child, ok := v.(map[string]any); ok && containsIP(child) {
				return true
			}
		}
		return false
	}
	return containsIP(p.DNS[0])
}

func (draft *planDraft) normalizeDNS() error {
	for i, p := range draft.state.Policies {
		if policyStatus(p, draft.document) != "synced" || !hasLegacyIPMatch(p, draft.setKinds()) {
			continue
		}
		domain := false
		for _, c := range p.Conditions {
			if c.Kind == "rule_set" {
				for _, tag := range c.Values {
					kind := draft.kinds[tag]
					if kind != "ip" && kind != "ip-source" && !has(p.RouteOnlySets, tag) {
						domain = true
					}
				}
			} else if c.Kind != "ip_cidr" {
				domain = true
			}
		}
		if !domain {
			draft.state.Policies[i].GroupID = ""
			draft.state.Policies[i].DNSServer = ""
		}
		if err := draft.rebuildPolicy(i); err != nil {
			return err
		}
	}
	if len(draft.plan.Affected) == 0 {
		return fmt.Errorf("no managed DNS match needs correction")
	}
	return nil
}
