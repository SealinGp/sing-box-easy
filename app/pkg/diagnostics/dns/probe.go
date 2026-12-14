package dns

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/ruleset"
	"github.com/sagernet/sing-box/option"
)

// maxDomainLength is the DNS limit for a name. Enforced so a probe cannot be
// used to push arbitrary payloads at the configured resolvers.
const maxDomainLength = 253

// logSettleDelay gives sing-box a moment to flush its decision lines before
// the log window is read back.
const logSettleDelay = 250 * time.Millisecond

// logWindowLines is how much log to snapshot either side of the query. Large
// enough to survive a burst of concurrent DNS traffic between the two reads.
const logWindowLines = 300

// SupportedQueryTypes are the record types the UI may ask for. Restricted on
// purpose: these are the ones that answer "where does this domain point".
var SupportedQueryTypes = []string{"A", "AAAA", "CNAME", "TXT", "MX", "NS"}

// Result is the full answer to one probe.
type Result struct {
	Domain    string `json:"domain"`
	QueryType string `json:"query_type"`

	// Live is what sing-box itself resolved. Nil when it could not be asked,
	// with LiveError explaining why.
	Live      *LiveResult `json:"live,omitempty"`
	LiveError string      `json:"live_error,omitempty"`

	// Attribution is the offline reconstruction of the routing decision.
	Attribution Attribution `json:"attribution"`

	// RunningVersion comes directly from the controller handling the probe.
	RunningVersion string `json:"running_version,omitempty"`
	// LoggedMatches are observations in the window, potentially from other queries.
	LoggedMatches []LoggedMatch `json:"logged_matches"`
	// LogStatus is a machine-readable note about the log evidence, translated
	// by the UI. Prose here would arrive in one language regardless of the
	// viewer's locale.
	LogStatus LogStatus `json:"log_status,omitempty"`
	// LogError carries the underlying message when LogStatus is "read_error".
	LogError string `json:"log_error,omitempty"`

	// ResolvedServer describes the predicted route target, when known.
	ResolvedServer *ServerDetail `json:"resolved_server,omitempty"`

	// Servers holds each directly reachable upstream's answer, for comparison.
	Servers []ServerResult `json:"servers"`
	// Disagreement is true when two reachable servers returned different
	// records — the signal that something is rewriting answers.
	Disagreement bool `json:"disagreement"`
}

// LogStatus explains what the log evidence amounts to.
type LogStatus string

const (
	// A matching log corroborates the prediction. The loaded revision remains unknown.
	LogStatusCorroborated LogStatus = "corroborated"
	LogStatusUnverified   LogStatus = "unverified"
	// LogStatusNoLines means nothing was logged: no rule matched, the answer
	// was cached, or sing-box is not running at debug level.
	LogStatusNoLines LogStatus = "no_lines"
	// LogStatusAmbiguous covers concurrent lookups and multi-step decisions.
	LogStatusAmbiguous LogStatus = "ambiguous"
	// LogStatusReadError means the log could not be read at all.
	LogStatusReadError LogStatus = "read_error"
)

// LogTailer supplies the log window for comparison. It matches the
// service controller's TailLogs shape so the handler can pass it straight
// through without the probe depending on the service package.
type LogTailer func(lines int, afterCursor string) ([]string, string, error)

// Options controls one probe run.
type Options struct {
	Domain    string
	QueryType string
	// CompareServers runs the per-upstream comparison. It issues real queries
	// to every reachable configured resolver, so it is opt-in.
	CompareServers bool
	// Tailer supplies supporting evidence from sing-box's debug log. Optional.
	Tailer LogTailer
	// RevisionUnchanged rechecks the snapshot after the log window closes.
	RevisionUnchanged func() bool
	// RawDNS is the `dns` section exactly as it appears in the config file.
	// The rule walk reads this rather than the decoded options, because the
	// pinned schema rejects a section from a newer sing-box outright.
	RawDNS json.RawMessage
	// Sets resolves `rule_set` tags so rules carrying one can be decided
	// rather than reported as undecidable. Optional, and owned by the caller:
	// it holds a handle on sing-box's cache file and must be Closed.
	Sets *ruleset.Loader
}

// Stage names the phases a probe passes through, in order. A caller that wants
// to report progress receives each one as it completes.
//
// These are the REAL phases, not a decomposition invented for the UI. Each has
// latency a user can feel:
//
//	StageAttribution  the offline rule walk — microseconds, effectively instant
//	StageLive         a query through sing-box's Clash API — a network RTT
//	StageLogged       logSettleDelay (250ms) plus two log reads and a diff
//	StageServers      one query per configured resolver, fanned out
//
// Note what is NOT here: a per-RULE stage. The rule walk is one synchronous
// pass, so emitting a stage per rule would mean sleeping between rules to
// manufacture a progression that does not exist. The UI paces the rungs itself
// and says that it is doing so; a diagnostic must not misreport its own timing.
type Stage string

const (
	StageAttribution Stage = "attribution"
	StageLive        Stage = "live"
	StageLogged      Stage = "logged"
	StageServers     Stage = "servers"
)

// StageFunc is called as each stage completes, with the result built so far.
//
// The Result pointer is the live one and keeps being written after the call
// returns, so an implementation must serialize what it needs before returning
// rather than retaining the pointer.
//
// Returning an error aborts the probe — used when the client has disconnected
// and the remaining work (which includes querying every configured resolver)
// would be for nobody.
type StageFunc func(stage Stage, partial *Result) error

// Run performs a probe against the supplied config.
//
// It never fails wholesale: each source (live answer, attribution, comparison)
// degrades independently so a probe still explains what it can when sing-box
// is stopped or the Clash API is off.
func Run(cfg *option.Options, opts Options) (*Result, error) {
	return RunStaged(cfg, opts, nil)
}

// RunStaged is Run with progress reporting. onStage may be nil.
func RunStaged(cfg *option.Options, opts Options, onStage StageFunc) (*Result, error) {
	domain, err := NormalizeQueryDomain(opts.Domain)
	if err != nil {
		return nil, err
	}

	queryType := strings.ToUpper(strings.TrimSpace(opts.QueryType))
	if queryType == "" {
		queryType = "A"
	}
	if !isSupportedType(queryType) {
		return nil, fmt.Errorf("unsupported query type %q", queryType)
	}

	result := &Result{
		Domain:        domain,
		QueryType:     queryType,
		LoggedMatches: []LoggedMatch{},
		Servers:       []ServerResult{},
	}

	// report runs the callback, if any, and propagates an abort.
	report := func(stage Stage) error {
		if onStage == nil {
			return nil
		}
		return onStage(stage, result)
	}

	var dns *option.DNSOptions
	if cfg != nil {
		dns = cfg.DNS
	}

	// Attribution runs on the RAW dns section, so a host running a newer
	// sing-box than this build still gets a full ladder. There is no longer an
	// "attribution unavailable" state: the walk cannot fail to read a section,
	// only fail to DECIDE individual rules, which it reports per rule.
	result.Attribution = AttributeRaw(opts.RawDNS, Query{
		Domain: domain,
		Type:   queryType,
		Sets:   opts.Sets,
	})

	// Emitted first and on its own because it is the only stage that is
	// instant: the ladder can be on screen before the live query has returned.
	if err := report(StageAttribution); err != nil {
		return result, nil
	}

	client, clientErr := probeClient(cfg)
	var before []string
	var readErr error
	if opts.Tailer != nil && clientErr == nil {
		result.RunningVersion = client.RunningVersion(context.Background())
		before, _, readErr = opts.Tailer(logWindowLines, "")
	}

	if clientErr != nil {
		result.LiveError = clientErr.Error()
	} else {
		live, queryErr := client.Query(domain, queryType)
		if queryErr != nil {
			result.LiveError = queryErr.Error()
		} else {
			result.Live = live
		}
	}
	if err := report(StageLive); err != nil {
		return result, nil
	}

	if readErr != nil {
		result.LogStatus, result.LogError = LogStatusReadError, readErr.Error()
	} else if opts.Tailer != nil && clientErr == nil {
		result.collectLoggedMatches(opts, before)
	}

	// A log window cannot override the predicted server. A corroborated
	// route has already been checked against this exact target.
	if dns != nil {
		result.ResolvedServer = DescribeServer(dns.Servers, result.Attribution.Server)
	}
	if err := report(StageLogged); err != nil {
		return result, nil
	}

	if opts.CompareServers && dns != nil {
		result.Servers = QueryServers(dns.Servers, domain, queryType)
		result.Disagreement = hasDisagreement(result.Servers)
		if err := report(StageServers); err != nil {
			return result, nil
		}
	}

	return result, nil
}

func probeClient(cfg *option.Options) (*ClashClient, error) {
	if cfg == nil {
		return nil, errors.New("no configuration loaded")
	}
	client, err := NewClashClient(cfg.Experimental)
	if errors.Is(err, ErrClashAPIDisabled) {
		return nil, errors.New("sing-box cannot be queried: enable experimental.clash_api to see the live answer")
	}
	return client, err
}

func (r *Result) collectLoggedMatches(opts Options, before []string) {
	time.Sleep(logSettleDelay)
	after, _, err := opts.Tailer(logWindowLines, "")
	if err != nil {
		r.LogStatus, r.LogError = LogStatusReadError, err.Error()
		return
	}
	lines, ok := newLogWindow(before, after)
	if !ok {
		r.LogStatus = LogStatusUnverified
		return
	}
	r.assessLogs(lines, opts.RevisionUnchanged != nil && opts.RevisionUnchanged())
}

// File and syslog tails ignore cursors. Require a continuous old suffix at
// the start of the new snapshot. A short tail cannot have scrolled. For a
// full tail, reject repeated overlaps instead of choosing a convenient one.
func newLogWindow(before, after []string) ([]string, bool) {
	if len(before) == 0 {
		return nil, len(after) == 0
	}
	if len(after) < logWindowLines {
		if len(after) < len(before) || !slices.Equal(before, after[:len(before)]) {
			return nil, false
		}
		return after[len(before):], true
	}
	overlap := 0
	for n := 1; n <= min(len(before), len(after)); n++ {
		if slices.Equal(before[len(before)-n:], after[:n]) {
			if overlap != 0 {
				return nil, false
			}
			overlap = n
		}
	}
	if overlap == 0 {
		return nil, false
	}
	return after[overlap:], true
}

// hasDisagreement reports whether two servers that both answered returned
// different record sets. Errors and skips are ignored: silence is not
// disagreement.
func hasDisagreement(results []ServerResult) bool {
	var reference []string
	found := false

	for _, result := range results {
		if result.SkipReason != "" || result.Error != "" || len(result.Records) == 0 {
			continue
		}
		if !found {
			reference = result.Records
			found = true
			continue
		}
		if !equalRecords(reference, result.Records) {
			return true
		}
	}

	return false
}

func equalRecords(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// NormalizeQueryDomain validates and canonicalises a user-supplied domain.
//
// The probe sends this name to configured resolvers, so it is validated at the
// boundary: a URL, a host:port pair or an address literal is rejected rather
// than silently coerced.
func NormalizeQueryDomain(input string) (string, error) {
	domain := normalizeDomain(input)
	if domain == "" {
		return "", errors.New("domain is required")
	}
	if len(domain) > maxDomainLength {
		return "", fmt.Errorf("domain is longer than %d characters", maxDomainLength)
	}
	if strings.ContainsAny(domain, " \t/\\?#@:") {
		return "", errors.New("enter a bare domain name, without a scheme, port or path")
	}
	if net.ParseIP(domain) != nil {
		return "", errors.New("enter a domain name, not an IP address")
	}
	if !strings.Contains(domain, ".") {
		return "", errors.New("enter a fully qualified domain, e.g. example.com")
	}
	for _, label := range strings.Split(domain, ".") {
		if label == "" {
			return "", errors.New("domain contains an empty label")
		}
		if len(label) > 63 {
			return "", errors.New("domain label is longer than 63 characters")
		}
	}

	return domain, nil
}

func isSupportedType(queryType string) bool {
	for _, supported := range SupportedQueryTypes {
		if supported == queryType {
			return true
		}
	}
	return false
}
