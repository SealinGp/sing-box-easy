package trafficpolicy

import (
	"os"
	"reflect"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/ruleset"
	"github.com/sagernet/sing-box/option"
)

// classifyRules mirrors the 1.14.1 distinction between destination CIDRs and
// other headless matchers, including their binary SRS representations.
func classifyRules(rules []option.HeadlessRule) string {
	kind := ""
	for _, r := range rules {
		next := "other"
		if r.Type == "logical" {
			next = classifyRules(r.LogicalOptions.Rules)
		} else {
			o := r.DefaultOptions
			ip := option.DefaultHeadlessRule{IPCIDR: o.IPCIDR, IPSet: o.IPSet, Invert: o.Invert}
			domain := option.DefaultHeadlessRule{Domain: o.Domain, DomainSuffix: o.DomainSuffix, DomainKeyword: o.DomainKeyword, DomainRegex: o.DomainRegex, DomainMatcher: o.DomainMatcher, AdGuardDomain: o.AdGuardDomain, AdGuardDomainMatcher: o.AdGuardDomainMatcher, Invert: o.Invert}
			switch {
			case (len(o.IPCIDR) > 0 || o.IPSet != nil) && reflect.DeepEqual(o, ip):
				next = "ip"
			case reflect.DeepEqual(o, domain) && !reflect.DeepEqual(o, option.DefaultHeadlessRule{Invert: o.Invert}):
				next = "domain"
			case len(o.IPCIDR) > 0 || o.IPSet != nil:
				next = "mixed"
			}
		}
		if kind != "" && kind != next {
			return "mixed"
		}
		kind = next
	}
	if kind == "" {
		return "unknown"
	}
	return kind
}

func contentKinds(d Rule) map[string]string {
	result := map[string]string{}
	cacheConfig, _ := section(d, "experimental")["cache_file"].(map[string]any)
	var cache *ruleset.CacheFile
	if cacheConfig["enabled"] == true {
		path, _ := cacheConfig["path"].(string)
		id, _ := cacheConfig["cache_id"].(string)
		if path == "" {
			path = ruleset.DefaultCachePath
		}
		cache, _ = ruleset.OpenCacheFile(path, id)
		if cache != nil {
			defer cache.Close()
		}
	}
	for _, raw := range array(section(d, "route")["rule_set"]) {
		set, _ := raw.(map[string]any)
		tag, _ := set["tag"].(string)
		format, _ := set["format"].(string)
		var content []byte
		switch set["type"] {
		case "remote":
			if cache != nil {
				if saved := cache.LoadRuleSet(tag); saved != nil {
					content = saved.Content
				}
			}
		case "local":
			path, _ := set["path"].(string)
			if stat, err := os.Stat(path); err == nil && stat.Mode().IsRegular() && stat.Size() < 64<<20 {
				content, _ = os.ReadFile(path)
			}
		default:
			content = encoded(Rule{"version": 1, "rules": set["rules"]})
		}
		kind := "unknown"
		if len(content) > 0 {
			if members, err := ruleset.Decode(format, content); err == nil {
				kind = classifyRules(members)
			}
		}
		if kind == "unknown" && ipOnlySet(set) {
			kind = "ip-source"
		}
		result[tag] = kind
	}
	return result
}
