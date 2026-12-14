package dns

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

// LoggedMatch preserves the original decision even when its rule position
// cannot be decoded or the request that produced it is uncertain.
type LoggedMatch struct {
	LoggedIndex int    `json:"logged_index"`
	ConfigIndex int    `json:"config_index"` // -1 if unknown
	Description string `json:"description"`
	Action      string `json:"action"`
	// Verified means the evidence agrees with this snapshot's prediction.
	// Clash exposes neither a per-query ID nor the loaded configuration hash.
	Verified bool   `json:"verified"`
	Raw      string `json:"raw"`
}

var matchLinePattern = regexp.MustCompile(`(?:^|\s)dns:\s+match\[(\d+)\](.*?)=>\s*(.+?)\s*$`)
var exchangePattern = regexp.MustCompile(`(?:^|\s)dns:\s+exchange\s+(\S+)\s+IN\s+(\S+)\s*$`)

type indexFormat uint8

const (
	unknownIndex indexFormat = iota
	legacyIndex
	zeroBasedIndex
)

// Source and binary fixtures pin both sides of the format change. Never
// choose a format from parity: match[1] is legal in both.
func formatForVersion(version string) indexFormat {
	version = strings.TrimPrefix(version, "v")
	if version == "1.15.0-beta.1" {
		return zeroBasedIndex
	}
	v, err := core.ParseCoreVersion("sing-box version " + version)
	if err != nil || v.Major != 1 || version != fmt.Sprintf("1.%d.%d", v.Minor, v.Patch) {
		return unknownIndex
	}
	switch {
	case version == "1.12.12", v.Minor == 13 && v.Patch <= 21:
		return legacyIndex
	case v.Minor == 14 && v.Patch <= 9:
		return zeroBasedIndex
	default:
		return unknownIndex
	}
}

func (format indexFormat) decode(logged int) int {
	switch format {
	case zeroBasedIndex:
		if logged >= 0 {
			return logged
		}
	case legacyIndex:
		if logged >= 1 && logged%2 == 1 {
			return (logged - 1) / 2
		}
	}
	return -1
}

// ParseMatchLines extracts DNS decisions in order. Route logger messages
// contain the same match[N] syntax but refer to a different rule list.
func ParseMatchLines(lines []string, version string) []LoggedMatch {
	format := formatForVersion(version)
	matches := make([]LoggedMatch, 0, 4)
	for _, line := range lines {
		groups := matchLinePattern.FindStringSubmatch(core.PlainLog(line))
		if groups == nil {
			continue
		}
		logged, err := strconv.Atoi(groups[1])
		if err != nil {
			continue
		}
		matches = append(matches, LoggedMatch{
			LoggedIndex: logged,
			ConfigIndex: format.decode(logged),
			Description: strings.TrimSpace(groups[2]),
			Action:      strings.TrimSpace(groups[3]),
			Raw:         strings.TrimSpace(line),
		})
	}
	return matches
}

// A truncated list, a missing description or just the same condition key
// cannot distinguish adjacent rules. Prefer a missed corroboration to a guess.
func agreesWithRule(m LoggedMatch, a Attribution) bool {
	i := m.ConfigIndex
	if !a.Exact || i < 0 || i >= len(a.Rules) || i != a.MatchedIndex {
		return false
	}
	rule := a.Rules[i]
	if rule.Index != i || rule.State != MatchStateMatched || !rule.Terminal ||
		m.Description == "" || strings.Contains(m.Description, "...+") || m.Description != rule.Summary {
		return false
	}
	switch rule.Action {
	case dnsActionRoute:
		return rule.Server != "" && m.Action == "route("+rule.Server+")"
	case "reject", "predefined":
		return m.Action == rule.Action || strings.HasPrefix(m.Action, rule.Action+"(") && strings.HasSuffix(m.Action, ")")
	default:
		return false
	}
}

// An exchange marker ties the question and type to the decision window.
// Multiple decisions can also be an evaluate/respond chain. Preserve every
// line in order without choosing a winner in either case.
func (r *Result) assessLogs(lines []string, revisionUnchanged bool) {
	matches := ParseMatchLines(lines, r.RunningVersion)
	r.LoggedMatches = matches
	for i, m := range matches {
		if m.ConfigIndex >= len(r.Attribution.Rules) {
			matches[i].ConfigIndex = -1
		}
	}
	if len(matches) == 0 {
		r.LogStatus = LogStatusNoLines
		return
	}
	if len(matches) > 1 {
		r.LogStatus = LogStatusAmbiguous
		return
	}
	r.LogStatus = LogStatusUnverified
	questions := 0
	questionMatches := false
	var exchangeID string
	for _, line := range lines {
		line = core.PlainLog(line)
		if question := exchangePattern.FindStringSubmatch(line); question != nil {
			exchangeID = core.DNSLogID(line)
			questions++
			questionMatches = normalizeDomain(question[1]) == r.Domain && question[2] == r.QueryType
		} else if matchLinePattern.MatchString(line) && questions == 0 {
			return
		} else if strings.Contains(line, "dns: lookup domain ") {
			r.LogStatus = LogStatusAmbiguous
			return
		}
	}
	if questions > 1 || (questions == 1 && exchangeID != core.DNSLogID(matches[0].Raw)) {
		r.LogStatus = LogStatusAmbiguous
		return
	}
	if !questionMatches || r.Live == nil || !revisionUnchanged || !agreesWithRule(matches[0], r.Attribution) {
		return
	}
	matches[0].Verified = true
	r.LogStatus = LogStatusCorroborated
}
