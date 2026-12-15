package traffic

import (
	"context"
	"encoding/json"
	"net/netip"
	"regexp"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/model"
)

type TraceRequest struct {
	Start       int64  `json:"start"`
	Host        string `json:"host"`
	Destination string `json:"destination_ip"`
	Exit        string `json:"exit"`
	Rule        string `json:"rule"`
}

type Trace struct {
	Health           *model.ExitHealth `json:"health,omitempty"`
	Revisions        singbox.Revisions `json:"revisions"`
	Answers          []string          `json:"answers"`
	Resolvers        []string          `json:"resolvers"`
	RuleIndex        *int              `json:"rule_index,omitempty"`
	Matches          int               `json:"matches"`
	Sets             []string          `json:"sets"`
	SubscriptionID   string            `json:"subscription_id,omitempty"`
	Subscription     string            `json:"subscription,omitempty"`
	Refreshed        int64             `json:"refreshed,omitempty"`
	OwnershipChanged bool              `json:"ownership_changed,omitempty"`
}

type subscriptions interface {
	List() ([]*model.Subscription, error)
	LatestExitHealth(id, tag string) *model.ExitHealth
}

type observations interface {
	Revisions(int64) singbox.Revisions
	TailLogs(int, string) (singbox.LogChunk, error)
}

// Trace enriches the UI's frozen row, including rows already closed. No probe
// is run against a submitted address and no connection data is persisted.
func (s *Service) Trace(ctx context.Context, r TraceRequest, core observations, subs subscriptions) Trace {
	result := Trace{Answers: []string{}, Resolvers: []string{}, Sets: []string{}, Revisions: core.Revisions(r.Start)}
	if r.Start <= 0 {
		result.Revisions.LastChange = nil
		result.Revisions.LastLaunch = nil
	}
	if r.Host != "" {
		if tail, err := core.TailLogs(400, ""); err == nil {
			result.dns(tail.Lines, r)
		}
	}
	if r.Exit != "" && subs != nil {
		result.owner(r, subs)
	}
	if r.Rule == "" || r.Rule == "final" {
		return result
	}
	client, err := s.controller("connection trace")
	if err != nil {
		return result
	}
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	rules, err := client.Rules(ctx)
	if err != nil {
		return result
	}
	doc, err := s.config.GetConfigDocument()
	if err == nil {
		result.route(r, rules, doc.Raw)
	}
	return result
}

type matcher struct {
	Sets     json.RawMessage `json:"rule_set"`
	Children []matcher       `json:"rules"`
}

func (t *Trace) route(r TraceRequest, rules []clashapi.Rule, raw []byte) {
	pos := -1
	for i, rule := range rules {
		if ruleKey(rule) == r.Rule {
			pos = i
			t.Matches++
		}
	}
	// Identical rule strings, edits after startup and older connections
	// cannot identify a historical rule by today's position.
	rev := t.Revisions
	if t.Matches != 1 || rev.State != "applied" || rev.Started <= 0 || r.Start < rev.Started*1000 ||
		config.Fingerprint(raw) != rev.Active {
		return
	}
	var doc struct {
		Route struct {
			Rules []matcher `json:"rules"`
		} `json:"route"`
	}
	if json.Unmarshal(raw, &doc) != nil || len(doc.Route.Rules) != len(rules) {
		return
	}
	t.RuleIndex = &pos
	var walk func(matcher)
	walk = func(m matcher) {
		var tag string
		var tags []string
		if json.Unmarshal(m.Sets, &tag) == nil && tag != "" {
			tags = []string{tag}
		} else {
			_ = json.Unmarshal(m.Sets, &tags)
		}
		for _, v := range tags {
			t.Sets = appendUnique(t.Sets, v)
		}
		for _, child := range m.Children {
			walk(child)
		}
	}
	walk(doc.Route.Rules[pos])
}

var (
	question   = regexp.MustCompile(`(?:^|\s)dns:\s+exchange\s+(\S+)\s+IN\s+(A|AAAA)\s*$`)
	answer     = regexp.MustCompile(`(?:^|\s)dns:\s+exchanged\s+(A|AAAA)\s+(\S+)\s+\d+\s+IN\s+(A|AAAA)\s+(\S+)\s*$`)
	resolution = regexp.MustCompile(`\bdns:\s+match\[\d+\].*?=>\s+(?:route|evaluate)\(([^(),\s]{1,128})\)\s*$`)
)

func appendUnique(values []string, v string) []string {
	for _, value := range values {
		if v == value {
			return values
		}
	}
	if len(values) >= 16 || v == "" {
		return values
	}
	return append(values, v)
}

// Even an exact name/address pair in a DNS log is circumstantial. A query
// ID connects DNS lines to each other, never to a Clash connection UUID.
func (t *Trace) dns(lines []string, r TraceRequest) {
	host := strings.TrimSuffix(r.Host, ".")
	if host == "" {
		return
	}
	if len(lines) > 400 {
		lines = lines[len(lines)-400:]
	}
	type query struct {
		kind                       string
		routes                     []string
		matched, answered, invalid bool
	}
	queries := map[string]*query{}
	var ordered []*query
	for _, line := range lines {
		if len(line) > 4096 {
			continue
		}
		line = core.PlainLog(line)
		var q *query
		if id := core.DNSLogID(line); id != "" {
			q = queries[id]
			if strings.Contains(line, "dns: exchange ") {
				if q != nil {
					q.invalid = true
					continue
				}
				q = &query{}
				queries[id] = q
				ordered = append(ordered, q)
				if match := question.FindStringSubmatch(line); match != nil && strings.EqualFold(strings.TrimSuffix(match[1], "."), host) {
					q.kind = match[2]
				}
			}
			if q != nil && q.kind != "" && !q.answered {
				if action := resolution.FindStringSubmatch(line); action != nil {
					q.routes = appendUnique(q.routes, action[1])
				}
			}
		}
		m := answer.FindStringSubmatch(line)
		if m == nil || m[1] != m[3] || !strings.EqualFold(strings.TrimSuffix(m[2], "."), host) {
			continue
		}
		addr, err := netip.ParseAddr(m[4])
		if err != nil || (m[1] == "A") != addr.Is4() || addr.Zone() != "" {
			continue
		}
		t.Answers = appendUnique(t.Answers, addr.String())
		if q != nil && q.kind == m[1] {
			q.answered = true
			if r.Destination == "" || r.Destination == addr.String() {
				q.matched = true
			}
		}
	}
	for _, q := range ordered {
		if q.invalid || !q.matched {
			continue
		}
		for _, server := range q.routes {
			t.Resolvers = appendUnique(t.Resolvers, server)
		}
	}
}

func (t *Trace) owner(r TraceRequest, subs subscriptions) {
	providers, err := subs.List()
	if err != nil {
		return
	}
	var owner *model.Subscription
	for _, p := range providers {
		if p == nil || p.ID == "" || !model.TagBelongsToSubscription(r.Exit, p.ID) {
			continue
		}
		if owner != nil {
			return
		}
		owner = p
	}
	if owner == nil {
		return
	}
	t.Subscription = owner.Name
	t.SubscriptionID = owner.ID
	if !owner.LastUpdate.IsZero() {
		t.Refreshed = owner.LastUpdate.UnixMilli()
	}
	t.OwnershipChanged = r.Start <= 0 || t.Refreshed > r.Start || owner.CreatedAt.UnixMilli() > r.Start
	h := subs.LatestExitHealth(owner.ID, r.Exit)
	if h != nil && h.At >= t.Refreshed && h.At >= owner.CreatedAt.UnixMilli() {
		t.Health = h
	}
}
