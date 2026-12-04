package trafficpolicy

import (
	"fmt"
	"strings"
)

// renameRuleSet moves the definition and its references in the same journaled
// config/metadata transaction. An optional definition edit is checked against
// the snapshot the user opened before any of its fields are replaced.
func (draft *planDraft) renameRuleSet(old, next string, edit *RuleSetEdit) error {
	if old == "" || next == "" || strings.TrimSpace(next) != next || old == next {
		return fmt.Errorf("choose a different, non-empty rule-set tag")
	}
	sets := array(section(draft.document, "route")["rule_set"])
	index := -1
	for i, item := range sets {
		set, _ := item.(map[string]any)
		switch set["tag"] {
		case next:
			return fmt.Errorf("rule set %q already exists", next)
		case old:
			if index >= 0 {
				return fmt.Errorf("duplicate rule-set tag %q", old)
			}
			index = i
		}
	}
	if index < 0 {
		return fmt.Errorf("rule set %q not found", old)
	}
	if edit != nil {
		if hash(sets[index]) != hash(edit.Before) {
			return fmt.Errorf("rule set %q changed; reopen the editor before saving", old)
		}
		sets[index] = edit.After
	} else {
		sets[index].(map[string]any)["tag"] = next
	}
	for _, scope := range []string{"dns", "route"} {
		for _, r := range rules(draft.document, scope) {
			renameRuleMatcher(r, old, next)
		}
	}
	for _, item := range array(draft.document["inbounds"]) {
		in, _ := item.(map[string]any)
		if in["type"] == "tun" {
			renameTagField(in, "route_address_set", old, next)
			renameTagField(in, "route_exclude_address_set", old, next)
		}
	}
	for i := range draft.state.Policies {
		p := &draft.state.Policies[i]
		before := hash(p)
		for _, c := range p.Conditions {
			if c.Kind == "rule_set" {
				renameTags(c.Values, old, next)
			}
		}
		renameTags(p.RouteOnlySets, old, next)
		renameRuleMatcher(p.DNSMatch, old, next)
		for _, members := range [][]Rule{p.Route, p.DNS} {
			for _, r := range members {
				renameRuleMatcher(r, old, next)
			}
		}
		if hash(p) != before {
			draft.plan.Affected = append(draft.plan.Affected, p.Name)
		}
	}
	return nil
}

func renameTags(tags []string, old, next string) {
	for i, tag := range tags {
		if tag == old {
			tags[i] = next
		}
	}
}

func renameTagField(r Rule, key, old, next string) {
	switch value := r[key].(type) {
	case string:
		if value == old {
			r[key] = next
		}
	case []any:
		for i, item := range value {
			if item == old {
				value[i] = next
			}
		}
	}
}

func renameRuleMatcher(r Rule, old, next string) {
	renameTagField(r, "rule_set", old, next)
	for _, item := range array(r["rules"]) {
		child, _ := item.(map[string]any)
		renameRuleMatcher(child, old, next)
	}
}
