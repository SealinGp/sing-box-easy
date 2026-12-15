package trafficpolicy

import (
	"context"
	"strconv"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	mdns "github.com/miekg/dns"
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

type dnsCatalog struct {
	defaultResolver DNSDefault
	servers         []string
	paths           map[string]string
	rcodes          map[string]string
}

func dnsResolvers(dns Rule) dnsCatalog {
	final, ok := dns["final"].(string)
	invalid := DNSDefault{Source: "invalid", Tag: final}
	catalog := dnsCatalog{
		defaultResolver: invalid,
		servers:         []string{},
		paths:           map[string]string{},
		rcodes:          map[string]string{},
	}
	servers := array(dns["servers"])
	valid := (ok || dns["final"] == nil) && (servers != nil || dns["servers"] == nil)
	seen := make(map[string]bool)
	for _, raw := range servers {
		server, ok := raw.(Rule)
		if !ok {
			valid = false
			continue
		}
		tag, ok := server["tag"].(string)
		if !ok && server["tag"] != nil {
			valid = false
			continue
		}
		kind, detour, rcode := dnsTransport(server)
		if kind == "" {
			valid = false
			continue
		}
		// sing-box converts legacy rcode servers into rule actions before
		// assigning zero-based tags to the remaining unnamed transports.
		if kind == C.DNSTypeLegacyRcode {
			catalog.rcodes[tag] = rcode
			continue
		}
		i := len(seen)
		if tag == "" {
			tag = strconv.Itoa(i)
		} else {
			catalog.servers = append(catalog.servers, tag)
			catalog.paths[tag] = detour
		}
		if seen[tag] {
			valid = false
		}
		seen[tag] = true
		if tag != final && !(final == "" && i == 0) {
			continue
		}
		if kind == C.DNSTypeFakeIP {
			valid = false
		}
		source := "final"
		if final == "" {
			source = "first"
		}
		catalog.defaultResolver = DNSDefault{Source: source, Tag: tag, Type: kind, Detour: detour}
	}
	if !valid {
		catalog.defaultResolver = invalid
	} else if len(seen) == 0 && final == "" {
		catalog.defaultResolver = DNSDefault{Source: "local", Tag: "local", Type: "local"}
	}
	return catalog
}

// Upgrade only legacy transports. A newer core can support typed resolvers
// that are absent from the bundled decoder's registry.
func dnsTransport(server Rule) (kind, detour, rcode string) {
	kind, _ = server["type"].(string)
	detour, _ = server["detour"].(string)
	if kind != "" && kind != C.DNSTypeLegacy {
		if kind == C.DNSTypeLegacyRcode {
			return "", "", ""
		}
		return kind, detour, ""
	}
	var transport option.DNSServerOptions
	ctx := config.CreateContext(context.Background())
	if err := transport.UnmarshalJSONContext(ctx, encoded(server)); err != nil {
		return "", "", ""
	}
	if transport.Type == C.DNSTypeLegacyRcode {
		code, ok := transport.Options.(int)
		if !ok || mdns.RcodeToString[code] == "" {
			return "", "", ""
		}
		return transport.Type, "", mdns.RcodeToString[code]
	}
	if transport.Type == C.DNSTypeDHCP {
		// The legacy upgrader only carries over the interface for DHCP.
		detour = ""
	}
	return transport.Type, detour, ""
}
