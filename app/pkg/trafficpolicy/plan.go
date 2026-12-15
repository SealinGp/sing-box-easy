package trafficpolicy

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

func groupByID(state State, id string) (Group, error) {
	if id == "" {
		return Group{}, nil
	}
	for _, g := range state.Groups {
		if g.ID == id {
			return g, nil
		}
	}
	return Group{}, fmt.Errorf("DNS group not found")
}

// planDraft owns the mutable copies used to preview one command.
type planDraft struct {
	kinds    map[string]string
	document Rule
	state    State
	plan     Plan
}

// build applies a command to copies so previewing cannot alter live state.
func build(raw []byte, state State, c Command) (Plan, error) {
	d, err := decode(raw)
	if err != nil {
		return Plan{}, err
	}
	// Before/after must be independent; mutation helpers reuse section maps.
	var before Rule
	_ = json.Unmarshal(encoded(ruleView(d)), &before)
	beforeHash := hash(d)
	draft := planDraft{
		document: d,
		state:    cloneState(state),
		plan:     Plan{Revision: revision(d, state), Before: before, Affected: []string{}},
	}

	switch c.Action {
	case "rename_rule_set":
		err = draft.renameRuleSet(c.ID, c.Replacement, nil)
	case "edit_and_rename_rule_set":
		if c.RuleSetEdit == nil {
			return draft.plan, fmt.Errorf("rule set edit required")
		}
		old, _ := c.RuleSetEdit.Before["tag"].(string)
		next, _ := c.RuleSetEdit.After["tag"].(string)
		err = draft.renameRuleSet(old, next, c.RuleSetEdit)
	case "normalize_dns":
		err = draft.normalizeDNS()
	case "import_dns":
		err = draft.importDNS(&c)
	case "repair_policy":
		err = draft.repair(&c)
	case "save_group":
		err = draft.saveGroup(&c)
	case "delete_group", "detach_group":
		err = draft.removeGroup(&c)
	case "save_policy":
		err = draft.savePolicy(&c)
	case "delete_policy", "detach_policy", "restore_policy", "accept_policy":
		err = draft.changePolicyOwnership(&c)
	default:
		err = fmt.Errorf("unknown managed policy action")
	}
	if err != nil {
		return draft.plan, err
	}

	// A command must not split or duplicate a different policy's owned block.
	for _, old := range state.Policies {
		if i := draft.findPolicy(old.ID); i >= 0 && policyStatus(old, before) == "synced" && policyStatus(draft.state.Policies[i], d) != "synced" {
			return draft.plan, fmt.Errorf("change would split rules managed by %s", old.Name)
		}
	}
	p := draft.plan
	p.Command = c
	p.Command.Revision = p.Revision
	p.After = ruleView(d)
	p.state = draft.state
	p.document = encoded(d)
	p.ConfigChanged = beforeHash != hash(d)
	if err := dependency.Check(raw, p.document); err != nil {
		return p, err
	}
	if err := guardMetadata(draft.state, raw, p.document); err != nil {
		return p, err
	}
	candidate := []any{d, p.state}
	if c.Action == "save_policy" {
		// Local files and the remote cache can change without advancing the
		// document revision. Bind the DNS decision to the referenced sets
		// even when the generated policy has no DNS members.
		kinds := draft.policySetKinds(c.Policy)
		for tag, expected := range c.ExpectedSetKinds {
			if kind, ok := kinds[tag]; !ok || kind != expected {
				return p, fmt.Errorf("%w: %s", ErrRuleSetChanged, tag)
			}
		}
		if len(kinds) > 0 {
			candidate = append(candidate, kinds)
		}
	}
	p.Command.CandidateHash = hash(candidate)
	return p, nil
}

func (draft *planDraft) policySetKinds(policy *Policy) map[string]string {
	kinds := make(map[string]string)
	for _, condition := range policy.Conditions {
		if condition.Kind == "rule_set" {
			for _, tag := range condition.Values {
				kinds[tag] = draft.setKinds()[tag]
			}
		}
	}
	return kinds
}

func (draft *planDraft) findPolicy(id string) int {
	for i, x := range draft.state.Policies {
		if x.ID == id {
			return i
		}
	}
	return -1
}

// rebuildPolicy keeps the original positions when a DNS group changes.
func (draft *planDraft) rebuildPolicy(index int) error {
	state, d := &draft.state, draft.document

	old := state.Policies[index]
	r := locate(rules(d, "route"), old.Route)
	n := locate(rules(d, "dns"), old.DNS)
	if err := removeOwned(d, old); err != nil {
		return err
	}
	g, err := groupByID(*state, old.GroupID)
	if err != nil {
		return err
	}
	if old.GroupID != "" {
		if err = validateGroup(&g, d, *state); err != nil {
			return err
		}
	}
	old.RouteIndex = r
	old.DNSIndex = n
	if err = generate(&old, g, d, draft.setKinds()); err != nil {
		return err
	}
	if err = insert(d, old); err != nil {
		return err
	}
	state.Policies[index] = old
	draft.plan.Affected = append(draft.plan.Affected, old.Name)
	return nil
}

func (draft *planDraft) saveGroup(c *Command) error {
	state, d := &draft.state, draft.document

	if c.Group == nil {
		return fmt.Errorf("group required")
	}
	g := *c.Group
	index := -1
	for i, x := range state.Groups {
		if x.ID == g.ID {
			index = i
		}
	}
	if g.ID == "" {
		id, err := newID()
		if err != nil {
			return err
		}
		g.ID = id
	} else if index < 0 && !validID(g.ID) {
		return fmt.Errorf("invalid group ID")
	}
	if err := validateGroup(&g, d, *state); err != nil {
		return err
	}
	if index < 0 {
		state.Groups = append(state.Groups, g)
	} else {
		state.Groups[index] = g
		for i, x := range state.Policies {
			if x.GroupID == g.ID {
				if err := draft.rebuildPolicy(i); err != nil {
					return err
				}
			}
		}
	}
	c.Group = &g
	return nil
}

// removeGroup either leaves existing rules unmanaged or reassigns their DNS group.
func (draft *planDraft) removeGroup(c *Command) error {
	state, p := &draft.state, &draft.plan

	index := -1
	for i, g := range state.Groups {
		if g.ID == c.ID {
			index = i
		}
	}
	if index < 0 {
		return fmt.Errorf("group not found")
	}
	if c.Action == "detach_group" {
		kept := []Policy{}
		for _, x := range state.Policies {
			if x.GroupID == c.ID {
				p.Affected = append(p.Affected, x.Name)
			} else {
				kept = append(kept, x)
			}
		}
		state.Policies = kept
		state.Groups = append(state.Groups[:index], state.Groups[index+1:]...)
		return nil
	}
	for i, x := range state.Policies {
		if x.GroupID != c.ID {
			continue
		}
		if c.Replacement == "" || c.Replacement == c.ID {
			return fmt.Errorf("group is used by %s; choose a replacement first", x.Name)
		}
		if _, err := groupByID(*state, c.Replacement); err != nil {
			return err
		}
		state.Policies[i].GroupID = c.Replacement
		if err := draft.rebuildPolicy(i); err != nil {
			return err
		}
	}
	state.Groups = append(state.Groups[:index], state.Groups[index+1:]...)
	return nil
}

func (draft *planDraft) savePolicy(c *Command) error {
	state, d, p := &draft.state, draft.document, &draft.plan

	if c.Policy == nil {
		return fmt.Errorf("policy required")
	}
	next := *c.Policy
	next.CanAdopt = false
	next.Status = ""
	index := draft.findPolicy(next.ID)
	if next.ID == "" {
		id, err := newID()
		if err != nil {
			return err
		}
		next.ID = id
		next.Prefix = "dns_" + next.ID
	} else if index < 0 {
		if !validID(next.ID) {
			return fmt.Errorf("invalid policy ID")
		}
		next.Prefix = "dns_" + next.ID
	} else {
		old := state.Policies[index]
		next.Prefix = old.Prefix
		if err := removeOwned(d, old); err != nil {
			return err
		}
	}
	g, err := groupByID(*state, next.GroupID)
	if err != nil {
		return err
	}
	if next.GroupID != "" {
		if err := validateGroup(&g, d, *state); err != nil {
			return err
		}
	}
	if err := generate(&next, g, d, draft.setKinds()); err != nil {
		return err
	}
	for _, r := range rules(d, "dns") {
		if tag, ok := r["tag"].(string); ok && strings.HasPrefix(tag, next.Prefix+"_") {
			return fmt.Errorf("generated DNS tag collision; preview again")
		}
	}
	if err := insert(d, next); err != nil {
		return err
	}
	// Reject indistinguishable owned blocks rather than risking another rule.
	if policyStatus(next, d) != "synced" {
		return fmt.Errorf("an identical rule already exists; manage it manually rather than duplicating ownership")
	}
	if index < 0 {
		state.Policies = append(state.Policies, next)
	} else {
		state.Policies[index] = next
	}
	c.Policy = &next
	p.Affected = append(p.Affected, next.Name)
	return nil
}

func (draft *planDraft) changePolicyOwnership(c *Command) error {
	state, d, p := &draft.state, draft.document, &draft.plan

	index := draft.findPolicy(c.ID)
	if index < 0 {
		return fmt.Errorf("policy not found")
	}
	old := state.Policies[index]
	p.Affected = append(p.Affected, old.Name)
	if c.Action == "delete_policy" {
		if err := removeOwned(d, old); err != nil {
			return err
		}
	}
	if c.Action == "restore_policy" {
		if policyStatus(old, d) != "missing" {
			return fmt.Errorf("only completely missing policies can be restored automatically; review modified rules or stop managing first")
		}
		// A changed route can lose all identity. Restoration never deletes it;
		// user reviews the explicit additions and insertion positions.
		g, err := groupByID(*state, old.GroupID)
		if err != nil {
			return err
		}
		if old.GroupID != "" {
			if err := validateGroup(&g, d, *state); err != nil {
				return err
			}
		}
		if err := generate(&old, g, d, draft.setKinds()); err != nil {
			return err
		}
		if err := insert(d, old); err != nil {
			return err
		}
		state.Policies[index] = old
	} else if c.Action == "accept_policy" {
		next, group, err := acceptSettings(old, *state, d)
		if err != nil {
			return err
		}
		for i, g := range state.Groups {
			if g.ID == group.ID {
				state.Groups[i] = group
			}
		}
		state.Policies[index] = next
		for i, other := range state.Policies {
			if i != index && other.GroupID == group.ID {
				if err := draft.rebuildPolicy(i); err != nil {
					return err
				}
			}
		}
	} else {
		state.Policies = append(state.Policies[:index], state.Policies[index+1:]...)
	}
	return nil
}

func validID(id string) bool { return regexp.MustCompile(`^[A-Za-z0-9_-]{12}$`).MatchString(id) }
