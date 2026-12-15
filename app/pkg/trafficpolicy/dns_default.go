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
	if dns["servers"] != nil && servers == nil {
		return invalid
	}
	seen := make(map[string]bool)
	result := invalid
	for _, raw := range servers {
		server, ok := raw.(Rule)
		if !ok {
			return invalid
		}
		kind, detour := dnsTransport(server)
		if kind == "" {
			return invalid
		}
		// sing-box converts legacy rcode servers into rule actions before
		// assigning zero-based tags to the remaining unnamed transports.
		if kind == C.DNSTypeLegacyRcode {
			continue
		}
		i := len(seen)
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
		if kind == C.DNSTypeFakeIP {
			return invalid
		}
		source := "final"
		if final == "" {
			source = "first"
		}
		result = DNSDefault{Source: source, Tag: tag, Type: kind, Detour: detour}
	}
	if len(seen) == 0 && final == "" {
		return DNSDefault{Source: "local", Tag: "local", Type: "local"}
	}
	return result
}

// Upgrade only legacy transports. A newer core can support typed resolvers
// that are absent from the bundled decoder's registry.
func dnsTransport(server Rule) (kind, detour string) {
	kind, _ = server["type"].(string)
	detour, _ = server["detour"].(string)
	if kind != "" && kind != C.DNSTypeLegacy {
		if kind == C.DNSTypeLegacyRcode {
			return "", ""
		}
		return kind, detour
	}
	var transport option.DNSServerOptions
	ctx := config.CreateContext(context.Background())
	if err := transport.UnmarshalJSONContext(ctx, encoded(server)); err != nil {
		return "", ""
	}
	if transport.Type == C.DNSTypeDHCP {
		// The legacy upgrader only carries over the interface for DHCP.
		detour = ""
	}
	return transport.Type, detour
}
