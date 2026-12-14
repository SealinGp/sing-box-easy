package compatibility

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

type Location struct {
	Path string   `json:"path"`
	Tags []string `json:"tags,omitempty"`
}

type object = map[string]any
type locations map[string][]Location

func record(v any) object { obj, _ := v.(object); return obj }
func list(v any) []any    { values, _ := v.([]any); return values }
func name(v any) string   { s, _ := v.(string); return s }
func present(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case string:
		return x != ""
	case bool:
		return x
	case json.Number:
		return x != "0"
	case []any:
		return len(x) > 0
	case object:
		for _, value := range x {
			if present(value) {
				return true
			}
		}
		return false
	}
	return true
}

func (l locations) add(id, path string, tag any) {
	loc := Location{Path: path}
	if s := name(tag); s != "" {
		loc.Tags = []string{s}
	}
	for _, v := range list(tag) {
		if s := name(v); s != "" {
			loc.Tags = append(loc.Tags, s)
		}
	}
	l[id] = append(l[id], loc)
}

// Scans use source positions, not expanded tags, log counts or a round trip
// through the version-pinned option types. Unrelated data never leaves the host.
func scan(raw []byte) (locations, string) {
	var root object
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if !json.Valid(raw) || decoder.Decode(&root) != nil || root == nil {
		return nil, ""
	}
	result := locations{}
	route := record(root["route"])
	result.downloads(root, route)
	if len(list(route["rules"])) > 0 {
		for _, problem := range config.CheckReferences(raw) {
			if problem.Kind == config.ReferenceMissing && problem.Field == config.FieldRouteRules {
				result.add("missing_outbound", problem.Where+".outbound", problem.Tag)
			}
		}
	}
	for i, value := range list(root["inbounds"]) {
		inbound := record(value)
		if inbound["type"] == "tun" && name(inbound["stack"]) != "" {
			result.add("tun_stack", fmt.Sprintf("inbounds[%d].stack", i), inbound["tag"])
		}
	}
	result.dns(record(root["dns"]))
	cache := record(record(root["experimental"])["cache_file"])
	if cache["enabled"] == true && cache["store_rdrc"] == true {
		result.add("store_rdrc", "experimental.cache_file.store_rdrc", nil)
	}
	walkRules(route["rules"], "route.rules", func(rule object, path string) {
		switch name(rule["action"]) {
		case "direct":
			result.add("direct_action", path+".action", nil)
		case "", "route", "route-options":
			switch rule["fallback_delay"].(type) {
			case json.Number:
				result.add("numeric_delay", path+".fallback_delay", nil)
			case string:
				result.add("duration_delay", path+".fallback_delay", nil)
			}
		}
	})
	return result, fmt.Sprintf("%x", sha256.Sum256(raw))
}

func (l locations) downloads(root, route object) {
	direct := map[string]bool{}
	for _, value := range list(root["outbounds"]) {
		outbound := record(value)
		if outbound["type"] == "direct" && len(outbound) == 2 && name(outbound["tag"]) != "" {
			direct[name(outbound["tag"])] = true
		}
	}
	clients := map[string]object{}
	defaultClient := name(route["default_http_client"])
	for i, value := range list(root["http_clients"]) {
		client := record(value)
		tag := name(client["tag"])
		if tag == "" {
			continue
		}
		clients[tag] = client
		if i == 0 && defaultClient == "" {
			defaultClient = tag
		}
	}
	for i, value := range list(route["rule_set"]) {
		set := record(value)
		if set["type"] != "remote" {
			continue
		}
		path := fmt.Sprintf("route.rule_set[%d]", i)
		tag := set["tag"]
		client := set["http_client"]
		if name(set["download_detour"]) != "" {
			if present(client) {
				l.add("client_conflict", path+".http_client", tag)
			} else {
				l.add("download_detour", path+".download_detour", tag)
			}
			continue
		}
		if !present(client) {
			if defaultClient == "" {
				l.add("implicit_client", path, tag)
				continue
			}
			client = defaultClient
		}
		options := record(client)
		if ref := name(client); ref != "" {
			options = clients[ref]
		}
		if direct[name(options["detour"])] {
			l.add("empty_direct", path, tag)
		}
	}
}

func walkRules(rules any, prefix string, visit func(object, string)) {
	for i, value := range list(rules) {
		rule := record(value)
		path := fmt.Sprintf("%s[%d]", prefix, i)
		visit(rule, path)
		if rule["type"] == "logical" {
			walkRules(rule["rules"], path+".rules", visit)
		}
	}
}

func (l locations) dns(dns object) {
	if dns["independent_cache"] == true {
		l.add("independent_cache", "dns.independent_cache", nil)
	}
	for i, value := range list(dns["servers"]) {
		server := record(value)
		if name(server["type"]) == "" && name(server["address"]) != "" {
			l.add("legacy_server", fmt.Sprintf("dns.servers[%d].address", i), server["tag"])
		}
	}
	var modern []Location
	walkRules(dns["rules"], "dns.rules", func(rule object, path string) {
		if rule["rule_set_ip_cidr_accept_empty"] == true {
			l.add("dns_empty", path+".rule_set_ip_cidr_accept_empty", nil)
		}
		if !present(rule["match_response"]) {
			for _, key := range []string{"ip_cidr", "ip_is_private", "ip_accept_any"} {
				if present(rule[key]) {
					l.add("dns_address", path+"."+key, nil)
				}
			}
		}
		action := name(rule["action"])
		canSetStrategy := action == "" || action == "route" || action == "evaluate" || action == "route-options"
		if strategy := name(rule["strategy"]); canSetStrategy && strategy != "" && strategy != "as_is" {
			l.add("dns_strategy", path+".strategy", nil)
		}
		if action == "evaluate" || action == "respond" {
			modern = append(modern, Location{Path: path + ".action"})
		}
		for _, key := range []string{"match_response", "response_rcode", "response_answer", "response_ns", "response_extra", "query_type", "ip_version", "race", "disable_optimistic_cache", "speculative"} {
			if present(rule[key]) || key == "response_rcode" && rule[key] != nil {
				modern = append(modern, Location{Path: path + "." + key})
			}
		}
	})
	if len(modern) > 0 && len(l["dns_address"])+len(l["dns_empty"])+len(l["dns_strategy"]) > 0 {
		l["mixed_dns"] = modern
	}
}
