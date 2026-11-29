package dualstack

import (
	"errors"
	"fmt"
	"net/netip"
	"strings"
)

// NormalizeDomains validates the request's domain list.
//
// Each name is validated the way the DNS probe validates its own, because both
// send the name onward: a URL, a host:port pair or an address literal is
// rejected rather than silently coerced into something that resolves.
func NormalizeDomains(input []string) ([]string, error) {
	seen := map[string]struct{}{}
	domains := make([]string, 0, len(input))

	for _, raw := range input {
		domain := strings.ToLower(strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(raw), ".")))
		if domain == "" {
			continue
		}
		if err := validateDomain(domain); err != nil {
			return nil, fmt.Errorf("%q: %w", raw, err)
		}
		if _, duplicate := seen[domain]; duplicate {
			continue
		}
		seen[domain] = struct{}{}
		domains = append(domains, domain)
	}

	if len(domains) == 0 {
		return nil, errors.New("at least one domain is required")
	}
	if len(domains) > MaxDomains {
		return nil, fmt.Errorf("at most %d domains per request, got %d", MaxDomains, len(domains))
	}
	return domains, nil
}

func validateDomain(domain string) error {
	if len(domain) > 253 {
		return errors.New("domain is longer than 253 characters")
	}
	if strings.ContainsAny(domain, " \t/\\?#@:") {
		return errors.New("enter a bare domain name, without a scheme, port or path")
	}
	if _, err := netip.ParseAddr(domain); err == nil {
		return errors.New("enter a domain name, not an IP address")
	}
	if !strings.Contains(domain, ".") {
		return errors.New("enter a fully qualified domain, e.g. example.com")
	}
	for _, label := range strings.Split(domain, ".") {
		if label == "" {
			return errors.New("domain contains an empty label")
		}
		if len(label) > 63 {
			return errors.New("domain label is longer than 63 characters")
		}
	}
	return nil
}
