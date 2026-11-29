package trafficpolicy

import (
	"fmt"
	"net/url"
	"strings"
)

// ipOnlySet recognizes the geoip directory of the published MetaCubeX dataset,
// independent of the local tag. Custom sets can be assigned route-only scope.
func ipOnlySet(set Rule) bool {
	address, _ := set["url"].(string)
	u, err := url.Parse(address)
	if err == nil {
		path := strings.TrimPrefix(u.Path, "/https://raw.githubusercontent.com/")
		if u.Host == "raw.githubusercontent.com" || (u.Host == "gh-proxy.com" && path != u.Path) {
			if strings.HasPrefix(strings.TrimPrefix(path, "/"), "MetaCubeX/meta-rules-dat/sing/geo/geoip/") {
				return true
			}
		}
	}
	return false
}

// dnsBranches projects OR alternatives onto conditions available before lookup.
// Dropping a required AND branch would change the meaning of the policy.
func dnsBranches(branches []Rule, p *Policy, kinds map[string]string) ([]Rule, error) {
	skip := map[string]bool{}
	for tag, kind := range kinds {
		if kind == "ip" || kind == "ip-source" {
			skip[tag] = true
		}
	}
	for _, tag := range p.RouteOnlySets {
		skip[tag] = true
	}
	result := []Rule{}
	for _, branch := range branches {
		if values, ok := branch["rule_set"].([]string); ok {
			keep := []string{}
			for _, v := range values {
				if !skip[v] {
					keep = append(keep, v)
				}
			}
			if len(keep) > 0 {
				result = append(result, Rule{"rule_set": keep})
				continue
			}
		} else if branch["ip_cidr"] == nil {
			result = append(result, branch)
			continue
		}
		if p.Mode == "and" && len(branches) > 1 {
			return nil, fmt.Errorf("DNS cannot evaluate an AND condition requiring a destination IP; use a separate domain policy or leave DNS unchanged")
		}
	}
	return result, nil
}

func matchBranches(branches []Rule, mode string) Rule {
	if len(branches) == 1 {
		return branches[0]
	}
	return Rule{"type": "logical", "mode": mode, "rules": branches}
}

// Validate the explicit query-time match independently of the connection match.
func validateDNSMatch(r Rule, kinds map[string]string) error {
	hasMatcher := false
	for k, v := range r {
		switch k {
		case "type", "mode", "invert":
			continue
		case "domain", "domain_suffix", "domain_keyword", "domain_regex", "query_type", "inbound", "source_ip_cidr", "source_ip_is_private", "ip_version":
		case "rule_set":
			values := array(v)
			if tag, ok := v.(string); ok {
				values = []any{tag}
			}
			for _, value := range values {
				tag, _ := value.(string)
				if kinds[tag] == "ip" || kinds[tag] == "ip-source" {
					return fmt.Errorf("DNS cannot match destination IP rule set %s before lookup", tag)
				}
			}
		case "rules":
			if len(array(v)) == 0 {
				return fmt.Errorf("empty DNS condition group")
			}
			for _, child := range array(v) {
				node, _ := child.(map[string]any)
				if err := validateDNSMatch(node, kinds); err != nil {
					return err
				}
			}
		default:
			return fmt.Errorf("unsupported query-time matcher: %s", k)
		}
		switch value := v.(type) {
		case []any:
			hasMatcher = hasMatcher || len(value) > 0
		case []string:
			hasMatcher = hasMatcher || len(value) > 0
		case string:
			hasMatcher = hasMatcher || value != ""
		case bool:
			hasMatcher = hasMatcher || value
		default:
			hasMatcher = hasMatcher || v != nil
		}
	}
	if !hasMatcher {
		return fmt.Errorf("choose a DNS match condition")
	}
	return nil
}
