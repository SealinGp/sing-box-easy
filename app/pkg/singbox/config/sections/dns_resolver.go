package sections

import (
	"encoding/json"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

// With one DNS transport, sing-box implicitly uses it for outbound resolution.
// Adding a second removes that inference (fatal since 1.14). Preserve the old
// choice explicitly in the same validated transaction; never choose a new DNS
// provider or overwrite an operator's explicit resolver.
func preserveImplicitDNSResolver(sections map[string]json.RawMessage, before, after []json.RawMessage) error {
	if len(before) != 1 || len(after) < 2 {
		return nil
	}
	tag := rawStringField(before[0], "tag")
	if tag == "" {
		return nil
	}
	retained := false
	for _, server := range after {
		if rawStringField(server, "tag") == tag {
			retained = true
		}
	}
	if !retained {
		return nil
	}
	route := map[string]json.RawMessage{}
	if raw := sections["route"]; len(raw) > 0 && string(raw) != "null" {
		if err := json.Unmarshal(raw, &route); err != nil {
			return fmt.Errorf("decode route configuration: %w", err)
		}
	}
	if raw, ok := route["default_domain_resolver"]; ok && string(raw) != "null" && string(raw) != `""` {
		return nil
	}
	route["default_domain_resolver"], _ = json.Marshal(tag)
	encoded, err := json.Marshal(route)
	if err != nil {
		return err
	}
	sections["route"] = encoded
	return nil
}

// A DNS preset may replace the transport named by route.default_domain_resolver.
// Its caller supplies a bootstrap server from the preset for that case, or for
// a multi-server configuration where no resolver can be inferred.
func applyResolverFallback(sections map[string]json.RawMessage, servers []json.RawMessage, fallback string) error {
	tags := make(map[string]bool, len(servers))
	for _, server := range servers {
		tags[rawStringField(server, "tag")] = true
	}
	if !tags[fallback] {
		return fault.New(fault.Input, fmt.Sprintf("resolver fallback %q is not in the new DNS servers", fallback))
	}
	route, err := readRawObjectSection(sections["route"], "route")
	if err != nil {
		return err
	}
	raw := route["default_domain_resolver"]
	var tag string
	var options map[string]json.RawMessage
	if len(raw) > 0 && json.Unmarshal(raw, &tag) != nil {
		if err := json.Unmarshal(raw, &options); err != nil {
			return fmt.Errorf("read default_domain_resolver: %w", err)
		}
		tag = rawStringField(raw, "server")
	}
	if (tag != "" && tags[tag]) || (tag == "" && len(servers) == 1) {
		return nil
	}
	name, _ := json.Marshal(fallback)
	if options != nil {
		options["server"] = name
		name, err = json.Marshal(options)
		if err != nil {
			return err
		}
	}
	route["default_domain_resolver"] = name
	sections["route"], err = json.Marshal(route)
	return err
}
