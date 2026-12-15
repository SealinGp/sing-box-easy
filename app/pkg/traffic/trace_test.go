package traffic

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/model"
)

func TestTraceDNSRequiresSameQueryAndAnswer(t *testing.T) {
	const exchange = " dns: exchange Foo.test. IN A"
	const result = " dns: exchanged A foo.test. 60 IN A 192.0.2.1"
	lines := []string{
		"[1 0ms]" + exchange,
		"[2 1ms] dns: exchange other.test. IN A",
		"[2 1ms] dns: match[1] => route(not-this)",
		"[2 1ms]" + result,
		"[1 1ms] dns: match[0] domain=foo.test => route(local)",
		"[1 1ms]" + result,
		"[1 2ms] dns: match[1] => route(late)",
		"[3 0ms]" + exchange,
		"[3 1ms] dns: match[0] => route(reused)",
		"[3 1ms]" + result,
		"[3 2ms]" + exchange,
		"[4 0ms] dns: exchanged AAAA foo.test. 60 IN AAAA 2001:db8::1",
		"[4 1ms] dns: exchanged A other.foo.test. 60 IN A 127.0.0.1",
		"[4 2ms] dns: exchanged A foo.test. 60 IN A private-token",
	}
	var trace Trace
	trace.dns(lines, TraceRequest{Host: "foo.test", Destination: "192.0.2.1"})
	if !reflect.DeepEqual(trace.Answers, []string{"192.0.2.1", "2001:db8::1"}) || !reflect.DeepEqual(trace.Resolvers, []string{"local"}) {
		t.Fatal(trace)
	}
	var different Trace
	different.dns(lines, TraceRequest{Host: "foo.test", Destination: "192.0.2.2"})
	if len(different.Resolvers) != 0 {
		t.Fatal(different)
	}
	var expired Trace
	expired.dns(append(lines, make([]string, 400)...), TraceRequest{Host: "foo.test"})
	if len(expired.Answers) != 0 {
		t.Fatal(expired)
	}
}

func TestTraceRequiresUniqueRuleAndMatchingLaunch(t *testing.T) {
	raw := []byte(`{"route":{"rules":[{"rules":[{"rule_set":"asia"},{"rule_set":["asia","west"]}]}]}}`)
	rule := clashapi.Rule{Payload: "match", Proxy: "route(exit)"}
	row := TraceRequest{Start: 2000, Rule: ruleKey(rule)}
	for _, condition := range []string{"current", "before", "pending", "external", "duplicate"} {
		tr := Trace{Revisions: singbox.Revisions{Started: 2, State: "applied", Active: config.Fingerprint(raw)}}
		rules := []clashapi.Rule{rule}
		switch condition {
		case "before":
			tr.Revisions.Started = 3
		case "pending":
			tr.Revisions.State = "pending"
		case "external":
			tr.Revisions.Active = "changed"
		case "duplicate":
			rules = append(rules, rule)
		}
		tr.route(row, rules, raw)
		if condition == "current" {
			if tr.RuleIndex == nil || *tr.RuleIndex != 0 || strings.Join(tr.Sets, ",") != "asia,west" {
				t.Fatal(tr)
			}
		} else if tr.RuleIndex != nil || len(tr.Sets) != 0 {
			t.Fatal(condition, tr)
		}
	}
}

type traceSources struct{}

func (traceSources) Revisions(int64) singbox.Revisions { return singbox.Revisions{State: "unknown"} }
func (traceSources) TailLogs(n int, cursor string) (singbox.LogChunk, error) {
	if n != 400 || cursor != "" {
		panic("unexpected log range")
	}
	return singbox.LogChunk{Lines: []string{"private-token"}}, nil
}
func (traceSources) List() ([]*model.Subscription, error) {
	return []*model.Subscription{{ID: "sub_1", Name: "one", URL: "https://private-token", LastUpdate: time.UnixMilli(1200)}, {ID: "sub_10", Name: "other"}}, nil
}

func TestTraceCurrentOwnershipIsNotHistoricalProof(t *testing.T) {
	tr := (&Service{}).Trace(context.Background(), TraceRequest{Host: "test", Start: 1000, Exit: "name | sub_1"}, traceSources{}, traceSources{})
	b, _ := json.Marshal(tr)
	if tr.Health == nil || tr.Health.DelayMS != 45 || tr.Subscription != "one" || tr.SubscriptionID != "sub_1" || !tr.OwnershipChanged || tr.Refreshed != 1200 || strings.Contains(string(b), "private-token") {
		t.Fatal(string(b))
	}
}

func (traceSources) LatestExitHealth(id, tag string) *model.ExitHealth {
	if id != "sub_1" || tag != "name | sub_1" {
		return nil
	}
	return &model.ExitHealth{At: 1300, State: "reachable", DelayMS: 45}
}

type staleSamples struct{ traceSources }

func (staleSamples) LatestExitHealth(id, tag string) *model.ExitHealth {
	return &model.ExitHealth{At: 1100, State: "failed"}
}
func TestTraceDropsProbeFromPreviousRefresh(t *testing.T) {
	var tr Trace
	tr.owner(TraceRequest{Start: 2000, Exit: "name | sub_1"}, staleSamples{})
	if tr.Health != nil || tr.OwnershipChanged || tr.Subscription != "one" {
		t.Fatal(tr)
	}
}
