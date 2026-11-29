package route

import (
	"net/netip"
	"regexp"
	"strings"

	"github.com/sagernet/sing-box/option"
)

func matchDomain(raw option.RawDefaultRule, target string) bool {
	for _, exact := range raw.Domain {
		if strings.EqualFold(exact, target) {
			return true
		}
	}
	for _, suffix := range raw.DomainSuffix {
		// sing-box treats a suffix without a leading dot as matching the name
		// itself as well as its subdomains (common/domain).
		lowered := strings.ToLower(suffix)
		if strings.HasSuffix(target, lowered) {
			return true
		}
		if !strings.HasPrefix(lowered, ".") && target == lowered {
			return true
		}
		if !strings.HasPrefix(lowered, ".") && strings.HasSuffix(target, "."+lowered) {
			return true
		}
	}
	for _, keyword := range raw.DomainKeyword {
		if keyword != "" && strings.Contains(target, strings.ToLower(keyword)) {
			return true
		}
	}
	for _, expression := range raw.DomainRegex {
		compiled, err := regexp.Compile(expression)
		if err != nil {
			// sing-box would have rejected the config, so this config is not
			// running as written; skipping beats guessing.
			continue
		}
		if compiled.MatchString(target) {
			return true
		}
	}
	return false
}

func inPrefixes(prefixes []string, address netip.Addr) bool {
	normalized := address.Unmap()
	for _, raw := range prefixes {
		if prefix, err := netip.ParsePrefix(raw); err == nil {
			if prefix.Contains(normalized) {
				return true
			}
			continue
		}
		if single, err := netip.ParseAddr(raw); err == nil && single.Unmap() == normalized {
			return true
		}
	}
	return false
}

func matchPortLists(port uint16, ports []uint16, ranges []string) bool {
	for _, candidate := range ports {
		if candidate == port {
			return true
		}
	}
	for _, raw := range ranges {
		start, end, ok := parseRange(raw)
		if ok && port >= start && port <= end {
			return true
		}
	}
	return false
}

// runtimeOnlyConditions names the conditions that need state living on the
// client's machine or in the running process.
func runtimeOnlyConditions(raw option.RawDefaultRule) []string {
	var conditions []string
	add := func(present bool, name string) {
		if present {
			conditions = append(conditions, name)
		}
	}
	add(len(raw.Client) > 0, "client")
	add(len(raw.AuthUser) > 0, "auth_user")
	add(len(raw.User) > 0, "user")
	add(len(raw.UserID) > 0, "user_id")
	add(len(raw.ProcessName) > 0, "process_name")
	add(len(raw.ProcessPath) > 0, "process_path")
	add(len(raw.ProcessPathRegex) > 0, "process_path_regex")
	add(len(raw.PackageName) > 0, "package_name")
	add(len(raw.NetworkType) > 0, "network_type")
	add(raw.NetworkIsExpensive, "network_is_expensive")
	add(raw.NetworkIsConstrained, "network_is_constrained")
	add(len(raw.WIFISSID) > 0, "wifi_ssid")
	add(len(raw.WIFIBSSID) > 0, "wifi_bssid")
	return conditions
}
