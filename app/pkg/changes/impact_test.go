package changes

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules"
)

type testRules struct{ extra string }

func (*testRules) ListFilters() ([]*rules.Filter, error) { return nil, nil }
func (r *testRules) ListGroups() ([]*rules.Group, error) {
	return []*rules.Group{{Name: "auto", ExtraTags: []string{r.extra}}}, nil
}

func TestRenameUsesGuardedPlan(t *testing.T) {
	ctx := context.Background()
	s, rt, h := fixture(t)
	group := &testRules{extra: "custom"}
	s.SetRules(group)
	k := dependency.Key{Kind: dependency.Outbound, Tag: "direct"}
	impact, err := s.Impact(ctx, k)
	b, _ := json.Marshal(impact)
	if err != nil || len(impact.Consumers) < 3 || len(impact.Owners) > 0 || bytes.Contains(b, []byte("secret.example")) {
		t.Fatal(err, string(b))
	}
	req := Request{Mode: "rename", Kind: k.Kind, Source: k.Tag, Name: "bypass", Revision: impact.Revision}
	p, err := s.Preview(ctx, 7, req)
	if err != nil || len(p.Edits) != 4 || p.ID == "" {
		t.Fatal(err, p)
	}
	group.extra = "direct"
	if _, err := s.Commit(ctx, 7, p.ID, false); !errors.Is(err, errStale) {
		t.Fatal("stale metadata", err)
	}
	if _, err := s.Preview(ctx, 7, req); err == nil || err.Error() != "managed" {
		t.Fatal("explicit group member", err)
	}
	group.extra = "custom"
	status, err := s.Commit(ctx, 7, p.ID, false)
	if err != nil || status.Mode != "rename" || status.State != "pending" || string(h.raw) != sample || rt.starts != 0 {
		t.Fatal(err, status)
	}
	raw, _ := os.ReadFile(s.manager.GetConfigPath())
	if bytes.Count(raw, []byte(`"bypass"`)) != 4 || !bytes.Contains(raw, []byte("9007199254740999")) {
		t.Fatal(string(raw))
	}
	if _, err := s.Preview(ctx, 7, req); !errors.Is(err, errStale) {
		t.Fatal("expected stale revision", err)
	}
	events := s.manager.RevisionHistory().Events
	if len(events) != 1 || events[0].Backup != status.Backup || events[0].Revision != status.Candidate {
		t.Fatal(events)
	}
}

func TestRenamePreservesSelectorEvidenceForRollback(t *testing.T) {
	s, _, _ := fixture(t)
	raw := []byte(`{"outbounds":[{"type":"direct","tag":"work"},{"type":"selector","tag":"choice","outbounds":["work"]},{"type":"selector","tag":"outer","outbounds":["choice"]}]}`)
	p, _, err := s.candidate(raw, Request{Mode: "rename", Revision: digest(raw), Kind: "outbound", Source: "choice", Name: "next"})
	if err != nil || len(p.Groups) != 2 {
		t.Fatal(err, p)
	}
	j := journal{Status: Status{Mode: "rename"}, Groups: p.Groups, From: p.Source, To: p.Name, Before: observation{Selected: map[string]string{"choice": "work", "outer": "choice"}}}
	next := j.forCandidate()
	if next.Groups[0] != "next" || next.Before.Selected["next"] != "work" || next.Before.Selected["outer"] != "next" || j.Before.Selected["outer"] != "choice" || j.Groups[0] != "choice" {
		t.Fatal(j, next)
	}
}
