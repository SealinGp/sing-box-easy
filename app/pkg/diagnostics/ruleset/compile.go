package ruleset

import (
	"net/netip"
	"regexp"
	"strconv"
	"strings"

	"github.com/sagernet/sing-box/option"
	"github.com/sagernet/sing/common/domain"
	"go4.org/netipx"
)

// compile turns an option rule into a matcher.
func compile(rule option.HeadlessRule) (matcher, error) {
	switch rule.Type {
	case "", "default":
		return compileDefault(rule.DefaultOptions)
	case "logical":
		compiled := &logicalMatcher{mode: rule.LogicalOptions.Mode, invert: rule.LogicalOptions.Invert}
		for _, sub := range rule.LogicalOptions.Rules {
			subMatcher, err := compile(sub)
			if err != nil {
				return nil, err
			}
			compiled.rules = append(compiled.rules, subMatcher)
		}
		return compiled, nil
	default:
		return nil, errUnknownRuleType(rule.Type)
	}
}

func compileDefault(options option.DefaultHeadlessRule) (matcher, error) {
	compiled := &defaultMatcher{invert: options.Invert}

	// Domain matchers. The pre-built matcher on the struct is what a binary
	// .srs carries — srs.Read populates DomainMatcher rather than the string
	// lists — so both shapes must be handled, exactly as NewDefaultHeadlessRule
	// does (rule_headless.go:48-58).
	if len(options.Domain) > 0 || len(options.DomainSuffix) > 0 {
		compiled.domainMatcher = domain.NewMatcher(options.Domain, options.DomainSuffix, false)
		compiled.hasDestAddress = true
	} else if options.DomainMatcher != nil {
		compiled.domainMatcher = options.DomainMatcher
		compiled.hasDestAddress = true
	}
	if len(options.AdGuardDomain) > 0 {
		compiled.adGuardMatcher = domain.NewAdGuardMatcher(options.AdGuardDomain)
		compiled.hasDestAddress = true
	} else if options.AdGuardDomainMatcher != nil {
		compiled.adGuardMatcher = options.AdGuardDomainMatcher
		compiled.hasDestAddress = true
	}
	if len(options.DomainKeyword) > 0 {
		compiled.domainKeyword = options.DomainKeyword
		compiled.hasDestAddress = true
	}
	for _, expression := range options.DomainRegex {
		compiledExpression, err := regexp.Compile(expression)
		if err != nil {
			return nil, err
		}
		compiled.domainRegex = append(compiled.domainRegex, compiledExpression)
		compiled.hasDestAddress = true
	}

	if len(options.IPCIDR) > 0 {
		set, err := buildIPSet(options.IPCIDR)
		if err != nil {
			return nil, err
		}
		compiled.ipSet = set
		compiled.hasDestAddress = true
	} else if options.IPSet != nil {
		compiled.ipSet = options.IPSet
		compiled.hasDestAddress = true
	}

	if len(options.SourceIPCIDR) > 0 {
		set, err := buildIPSet(options.SourceIPCIDR)
		if err != nil {
			return nil, err
		}
		compiled.sourceIPSet = set
		compiled.hasSourceIP = true
	} else if options.SourceIPSet != nil {
		compiled.sourceIPSet = options.SourceIPSet
		compiled.hasSourceIP = true
	}

	if len(options.Port) > 0 {
		compiled.ports = options.Port
		compiled.hasPort = true
	}
	for _, raw := range options.PortRange {
		parsed, err := parsePortRange(raw)
		if err != nil {
			return nil, err
		}
		compiled.portRange = append(compiled.portRange, parsed)
		compiled.hasPort = true
	}
	if len(options.SourcePort) > 0 {
		compiled.sourcePorts = options.SourcePort
		compiled.hasSourcePort = true
	}
	for _, raw := range options.SourcePortRange {
		parsed, err := parsePortRange(raw)
		if err != nil {
			return nil, err
		}
		compiled.sourcePortRange = append(compiled.sourcePortRange, parsed)
		compiled.hasSourcePort = true
	}

	if len(options.Network) > 0 {
		compiled.networks = options.Network
	}

	// Conditions that need state only a running sing-box on the client's
	// machine has. query_type is listed because a rule set can be shared
	// between the DNS and route rule trees; in a route context sing-box would
	// compare it against an unset value, and reporting that as a confident
	// miss would be a guess dressed as a fact.
	addIf := func(present bool, name string) {
		if present {
			compiled.unevaluable = append(compiled.unevaluable, name)
		}
	}
	addIf(len(options.ProcessName) > 0, "process_name")
	addIf(len(options.ProcessPath) > 0, "process_path")
	addIf(len(options.ProcessPathRegex) > 0, "process_path_regex")
	addIf(len(options.PackageName) > 0, "package_name")
	addIf(len(options.NetworkType) > 0, "network_type")
	addIf(options.NetworkIsExpensive, "network_is_expensive")
	addIf(options.NetworkIsConstrained, "network_is_constrained")
	addIf(len(options.WIFISSID) > 0, "wifi_ssid")
	addIf(len(options.WIFIBSSID) > 0, "wifi_bssid")
	addIf(len(options.QueryType) > 0, "query_type")

	compiled.empty = !compiled.hasDestAddress && !compiled.hasPort &&
		!compiled.hasSourceIP && !compiled.hasSourcePort &&
		len(compiled.networks) == 0 && len(compiled.unevaluable) == 0

	return compiled, nil
}

func buildIPSet(prefixes []string) (*netipx.IPSet, error) {
	var builder netipx.IPSetBuilder
	for _, raw := range prefixes {
		prefix, err := netip.ParsePrefix(raw)
		if err == nil {
			builder.AddPrefix(prefix)
			continue
		}
		address, addrErr := netip.ParseAddr(raw)
		if addrErr != nil {
			return nil, err
		}
		builder.Add(address)
	}
	return builder.IPSet()
}

func parsePortRange(raw string) (portRange, error) {
	// sing-box accepts "1000:2000", and an open end on either side.
	parts := strings.SplitN(raw, ":", 2)
	if len(parts) != 2 {
		return portRange{}, errBadPortRange(raw)
	}
	result := portRange{start: 0, end: 65535}
	if parts[0] != "" {
		value, err := strconv.ParseUint(parts[0], 10, 16)
		if err != nil {
			return portRange{}, err
		}
		result.start = uint16(value)
	}
	if parts[1] != "" {
		value, err := strconv.ParseUint(parts[1], 10, 16)
		if err != nil {
			return portRange{}, err
		}
		result.end = uint16(value)
	}
	return result, nil
}
