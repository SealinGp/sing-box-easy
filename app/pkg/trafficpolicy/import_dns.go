package trafficpolicy

import (
	"fmt"
	"time"
)

// importDNS takes ownership without rewriting the user's tags or rule order.
// The command carries the exact selected members, so a stale row cannot be adopted.
func (draft *planDraft) importDNS(c *Command) error {
	members := c.SourceDNS
	d := draft.document
	index := locate(rules(d, "dns"), members)
	if len(members) < 4 || index < 0 {
		return fmt.Errorf("DNS block changed or is ambiguous")
	}
	for _, p := range draft.state.Policies {
		for _, r := range p.DNS {
			for _, m := range members {
				if hash(r) == hash(m) {
					return fmt.Errorf("DNS block already managed by %s", p.Name)
				}
			}
		}
	}
	var servers []string
	tags := map[string]bool{}
	conditions := []Condition{}
	first := Rule{}
	timeout := 0
	for i, r := range members {
		if r["action"] != "evaluate" {
			break
		}
		tag, _ := r["tag"].(string)
		server, _ := r["server"].(string)
		if tag == "" || tags[tag] || server == "" {
			return fmt.Errorf("invalid parallel resolver")
		}
		tags[tag] = true
		servers = append(servers, server)
		match := Rule{}
		for k, v := range r {
			switch k {
			case "tag", "action", "server", "timeout":
			default:
				match[k] = v
			}
		}
		if i == 0 {
			first = match
			if err := validateDNSMatch(first, nil); err != nil {
				return err
			}

		} else if hash(match) != hash(first) {
			return fmt.Errorf("parallel queries have different matchers")
		}
		duration, _ := r["timeout"].(string)
		seconds := 0
		if duration != "" {
			parsed, err := time.ParseDuration(duration)
			if err != nil || parsed%time.Second != 0 || parsed <= 0 {
				return fmt.Errorf("unsupported timeout")
			}
			seconds = int(parsed / time.Second)
		}
		if i > 0 && seconds != timeout {
			return fmt.Errorf("parallel queries have different timeouts")
		}
		timeout = seconds
	}
	n := len(servers)
	if n < 2 || len(members) < 2*n || len(members) > 2*n+1 {
		return fmt.Errorf("incomplete parallel DNS block")
	}
	for _, r := range members[n : 2*n] {
		tag, _ := r["match_response"].(string)
		if len(r) != 4 || r["action"] != "respond" || r["race"] != true || r["response_rcode"] != "NOERROR" || !tags[tag] {
			return fmt.Errorf("unsupported response rule")
		}
		delete(tags, tag)
	}
	fallback := "general"
	if len(members) > 2*n {
		reject := Rule{"action": "reject", "method": "default", "no_drop": true}
		for k, v := range first {
			reject[k] = v
		}
		if hash(reject) != hash(members[2*n]) {
			return fmt.Errorf("unsupported fallback")
		}
		fallback = "strict"
	}
	if c.Group == nil {
		return fmt.Errorf("group required")
	}
	g := *c.Group
	g.Servers = servers
	g.Timeout = timeout
	g.Fallback = fallback
	for _, existing := range draft.state.Groups {
		if hash(existing.Servers) == hash(servers) && existing.Timeout == timeout && existing.Fallback == fallback {
			g = existing
			break
		}
	}
	existing, err := groupByID(draft.state, g.ID)
	if g.ID != "" && err == nil && hash(existing) != hash(g) {
		return fmt.Errorf("group settings differ from this DNS block")
	}
	if g.ID == "" || err != nil {
		if g.ID == "" {
			g.ID, err = newID()
			if err != nil {
				return err
			}
		} else if !validID(g.ID) {
			return fmt.Errorf("invalid group ID")
		}
		if err = validateGroup(&g, d, draft.state); err != nil {
			return err
		}
		draft.state.Groups = append(draft.state.Groups, g)
	}
	if c.ID == "" {
		var err error
		c.ID, err = newID()
		if err != nil {
			return err
		}
	}
	if !validID(c.ID) || draft.findPolicy(c.ID) >= 0 {
		return fmt.Errorf("invalid policy ID")
	}
	p := Policy{ID: c.ID, Name: g.Name, GroupID: g.ID, Mode: "or", Conditions: conditions, Prefix: "dns_" + c.ID, DNSIndex: index, DNS: members, DNSOnly: true, DNSMatch: first}
	if externalReferences(p, d) {
		return fmt.Errorf("other DNS rules depend on this block")
	}
	draft.state.Policies = append(draft.state.Policies, p)
	c.Group = &g
	draft.plan.Affected = append(draft.plan.Affected, p.Name)
	return nil
}
