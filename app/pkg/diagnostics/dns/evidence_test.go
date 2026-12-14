package dns

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/sagernet/sing-box/option"
)

const consecutiveRules = `{"servers":[{"type":"hosts","tag":"static"}],"rules":[
 {"domain":"0.example.test","server":"static"},
 {"domain":"1.example.test","server":"static"},
 {"domain":"2.example.test","server":"static"}]}`

func TestConsecutiveDNSRuleEvidence(t *testing.T) {
	for _, version := range []string{"1.12.12", "1.13.11", "1.13.21", "1.14.0", "1.14.9", "1.15.0-beta.1"} {
		for index := 0; index < 3; index++ {
			raw := index
			if strings.HasPrefix(version, "1.12.") || strings.HasPrefix(version, "1.13.") {
				raw = 2*index + 1
			}
			domain := fmt.Sprintf("%d.example.test", index)
			attr := AttributeRaw(json.RawMessage(consecutiveRules), Query{Domain: domain, Type: "A"})
			lines := []string{"DEBUG dns: exchange " + domain + ". IN A", fmt.Sprintf("DEBUG dns: match[%d] domain=%s => route(static)", raw, domain)}
			result := Result{Domain: domain, QueryType: "A", Attribution: attr, Live: &LiveResult{}, RunningVersion: version}
			result.assessLogs(lines, true)
			if result.LogStatus != LogStatusCorroborated || len(result.LoggedMatches) != 1 || !result.LoggedMatches[0].Verified || result.LoggedMatches[0].ConfigIndex != index || result.LoggedMatches[0].LoggedIndex != raw {
				t.Errorf("version %s index %d: %q %+v", version, index, result.LogStatus, result.LoggedMatches)
			}
		}
	}
}

func TestUncertainEvidenceCannotOverridePrediction(t *testing.T) {
	const query = "DEBUG dns: exchange 1.example.test. IN A"
	const match = "DEBUG dns: match[1] domain=1.example.test => route(static)"
	for _, tc := range []struct {
		name  string
		lines []string
		want  LogStatus
	}{
		{"different ids", []string{"[10 1ms] " + query[6:], "[11 2ms] " + match[6:]}, LogStatusAmbiguous},
		{"one missing id", []string{"[10 1ms] " + query[6:], match}, LogStatusAmbiguous},
		{"concurrent", []string{query, "DEBUG dns: exchange other.example. IN AAAA", match}, LogStatusAmbiguous},
		{"duplicate query", []string{query, match, query}, LogStatusAmbiguous},
		{"two matches", []string{query, match, match}, LogStatusAmbiguous},
		{"ordered chain", []string{query, "DEBUG dns: match[0] => evaluate(static)", "DEBUG dns: match[1] => respond"}, LogStatusAmbiguous},
		{"wrong type", []string{"DEBUG dns: exchange 1.example.test. IN AAAA", match}, LogStatusUnverified},
		{"other domain", []string{"DEBUG dns: exchange other.example. IN A", match}, LogStatusUnverified},
		{"out of order", []string{match, query}, LogStatusUnverified},
		{"timing only", []string{match}, LogStatusUnverified},
		{"same key", []string{query, strings.Replace(match, "1.example", "0.example", 1)}, LogStatusUnverified},
		{"wrong server", []string{query, strings.Replace(match, "static", "other", 1)}, LogStatusUnverified},
		{"wrong action", []string{query, strings.Replace(match, "route(static)", "reject", 1)}, LogStatusUnverified},
		{"wrong index", []string{query, strings.Replace(match, "[1]", "[0]", 1)}, LogStatusUnverified},
		{"no version", []string{query, match}, LogStatusUnverified},
		{"future version", []string{query, match}, LogStatusUnverified},
		{"revision changed", []string{query, match}, LogStatusUnverified},
		{"live failed", []string{query, match}, LogStatusUnverified},
		{"cached", []string{query}, LogStatusNoLines},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result := Result{Domain: "1.example.test", QueryType: "A", RunningVersion: "1.14.7", Live: &LiveResult{}}
			result.Attribution = AttributeRaw(json.RawMessage(consecutiveRules), Query{Domain: result.Domain, Type: "A"})
			if tc.name == "no version" {
				result.RunningVersion = ""
			}
			if tc.name == "future version" {
				result.RunningVersion = "2.0.0"
			}
			if tc.name == "live failed" {
				result.Live = nil
			}
			result.assessLogs(tc.lines, tc.name != "revision changed")
			if result.LogStatus != tc.want {
				t.Fatalf("status %v want %v", result.LogStatus, tc.want)
			}
			for _, m := range result.LoggedMatches {
				if m.Verified {
					t.Fatalf("verified: %+v", m)
				}
			}
			if tc.name == "ordered chain" && (len(result.LoggedMatches) != 2 || result.LoggedMatches[0].Action != "evaluate(static)" || result.LoggedMatches[1].Action != "respond") {
				t.Fatal("ordered decisions lost")
			}
		})
	}
}

func TestProbeRunningVersionAndLogWindow(t *testing.T) {
	for _, tc := range []struct {
		name string
		want LogStatus
	}{
		{"success", LogStatusCorroborated}, {"unsupported controller", LogStatusUnverified}, {"rotation", LogStatusUnverified},
		{"replay", LogStatusNoLines}, {"read failure", LogStatusReadError}, {"after failure", LogStatusReadError},
		{"missing revision", LogStatusUnverified}, {"unrelated server", LogStatusUnverified},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			controller := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/version":
					if tc.name == "unsupported controller" {
						http.NotFound(w, r)
						return
					}
					fmt.Fprint(w, `{"version":"sing-box 1.14.7"}`)
				case "/dns/query":
					fmt.Fprint(w, `{"Status":0,"Answer":[{"type":1,"name":"1.example.test.","data":"192.0.2.2"}]}`)
				default:
					http.NotFound(w, r)
				}
			}))
			defer controller.Close()
			cfg := &option.Options{
				DNS: &option.DNSOptions{},
				Experimental: &option.ExperimentalOptions{
					ClashAPI: &option.ClashAPIOptions{ExternalController: strings.TrimPrefix(controller.URL, "http://")},
				},
			}
			lines := []string{"anchor", "DEBUG dns: exchange 1.example.test. IN A", "DEBUG dns: match[1] domain=1.example.test => route(static)"}
			if tc.name == "unrelated server" {
				lines[2] = "DEBUG dns: match[1] domain=1.example.test => route(other)"
			}
			calls := 0
			opts := Options{
				Domain:            "1.example.test",
				RawDNS:            json.RawMessage(consecutiveRules),
				RevisionUnchanged: func() bool { return true },
			}
			if tc.name == "missing revision" {
				opts.RevisionUnchanged = nil
			}
			opts.Tailer = func(int, string) ([]string, string, error) {
				calls++
				if calls == 1 {
					switch tc.name {
					case "read failure":
						return nil, "", errors.New("read failed")
					case "rotation":
						return []string{"old log"}, "", nil
					case "replay":
						return lines, "", nil
					}
					return lines[:1], "", nil
				}
				if tc.name == "after failure" {
					return nil, "", errors.New("read failed")
				}
				return lines, "", nil
			}
			res, err := Run(cfg, opts)
			if err != nil || res.Live == nil || res.LogStatus != tc.want || res.ResolvedServer == nil || res.ResolvedServer.Tag != "static" {
				t.Fatalf("probe: %+v %v", res, err)
			}
			if tc.want == LogStatusReadError && res.LogError == "" {
				t.Fatal("lost read error")
			}
			if tc.want == LogStatusCorroborated && res.RunningVersion != "1.14.7" {
				t.Fatal("version not from controller")
			}
		})
	}
}

func TestUnknownIndexFormatsKeepRawEvidence(t *testing.T) {
	const line = "DEBUG dns: match[1] domain=1.example.test => route(static)"
	for _, version := range []string{"", "1.14.2-custom", "1.14.1fork", "2.0.0", "1.15.0-beta.2"} {
		matches := ParseMatchLines([]string{line}, version)
		if len(matches) != 1 || matches[0].LoggedIndex != 1 || matches[0].ConfigIndex != -1 || matches[0].Raw != line || matches[0].Verified {
			t.Fatalf("version %q: %+v", version, matches)
		}
	}
}

func TestSameDNSCorrelationID(t *testing.T) {
	q := Query{Domain: "1.example.test", Type: "A"}
	result := Result{Domain: q.Domain, QueryType: q.Type, RunningVersion: "1.14.7", Live: &LiveResult{}, Attribution: AttributeRaw(json.RawMessage(consecutiveRules), q)}
	result.assessLogs([]string{"DEBUG [10 1ms] dns: exchange 1.example.test. IN A", "DEBUG [10 2ms] dns: match[1] domain=1.example.test => route(static)"}, true)
	if result.LogStatus != LogStatusCorroborated {
		t.Fatal(result.LogStatus)
	}
}
