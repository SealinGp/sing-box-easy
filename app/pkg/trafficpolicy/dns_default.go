package trafficpolicy

import (
	"context"
	"strconv"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	C "github.com/sagernet/sing-box/constant"
	"github.com/sagernet/sing-box/option"
)

// DNSDefault describes the last resolver if no rule handled a query. Keep the
// snapshot limited to display fields, never the complete transport options.
type DNSDefault struct {
	Source string `json:"source"`
	Tag    string `json:"tag"`
	Type   string `json:"type"`
	Detour string `json:"detour,omitempty"`
}

func dnsDefault(dns Rule) DNSDefault {
	final, ok := dns["final"].(string)
	invalid := DNSDefault{Source: "invalid", Tag: final}
	if !ok && dns["final"] != nil {
		return invalid
	}
	servers := array(dns["servers"])
	if len(servers) == 0 && final == "" {
		if dns["servers"] != nil && servers == nil {
			return invalid
		}
		return DNSDefault{Source: "local", Tag: "local", Type: "local"}
	}
	// sing-box assigns untagged transports their zero-based index. The list
	// of selectable named resolvers omits these, so inspect the ordered array.
	seen := make(map[string]bool)
	result := invalid
	for i, raw := range servers {
		server, ok := raw.(Rule)
		if !ok {
			return invalid
		}
		tag, ok := server["tag"].(string)
		if !ok && server["tag"] != nil {
			return invalid
		}
		if tag == "" {
			tag = strconv.Itoa(i)
		}
		if seen[tag] {
			return invalid
		}
		seen[tag] = true
		if tag != final && !(final == "" && i == 0) {
			continue
		}
		kind, _ := server["type"].(string)
		// Only upgrade legacy transports. A newer core can support typed
		// resolvers that are absent from the bundled decoder's registry.
		if kind == "" || kind == C.DNSTypeLegacy {
			var transport option.DNSServerOptions
			ctx := config.CreateContext(context.Background())
			if err := transport.UnmarshalJSONContext(ctx, encoded(server)); err != nil {
				return invalid
			}
			kind = transport.Type
		}
		if kind == "" || kind == C.DNSTypeFakeIP || kind == C.DNSTypeLegacyRcode {
			return invalid
		}
		detour, _ := server["detour"].(string)
		source := "final"
		if final == "" {
			source = "first"
		}
		result = DNSDefault{Source: source, Tag: tag, Type: kind, Detour: detour}
	}
	return result
}
