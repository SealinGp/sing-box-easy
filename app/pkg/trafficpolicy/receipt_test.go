package trafficpolicy

import (
	"errors"
	"testing"
)

func TestCommitReceiptAndLostResponse(t *testing.T) {
	s, _, _ := setup(t)
	check := func(c Command, changed bool) Plan {
		t.Helper()
		p, err := s.Plan(ctx, c)
		if err != nil {
			t.Fatal(err)
		}
		receipt, err := s.CommitWithReceipt(ctx, p.Command)
		if err != nil {
			t.Fatal(err)
		}
		snap, err := s.Snapshot(ctx)
		if err != nil || !receipt.Saved || receipt.ConfigChanged != changed || receipt.RestartRequired != changed || p.ConfigChanged != changed || p.ResultRevision != snap.Revision {
			t.Fatalf("unexpected receipt %+v, preview %v, matched %v, err %v", receipt, p.ConfigChanged, p.ResultRevision == snap.Revision, err)
		}
		if err := s.Commit(ctx, p.Command); !errors.Is(err, ErrRevisionChanged) {
			t.Fatalf("replay %v", err)
		}
		return p
	}
	g := check(Command{Action: "save_group", Group: &Group{Name: "Group", Servers: []string{"a", "b"}, Timeout: 3, Fallback: "strict"}}, false).Command.Group
	check(Command{Action: "save_policy", Policy: &Policy{Name: "Sites", GroupID: g.ID, Outbound: "direct", Mode: "or", Conditions: []Condition{{Kind: "domain_suffix", Values: []string{"one.test"}}}}}, true)
	g.Name = "renamed"
	check(Command{Action: "save_group", Group: g}, false)
	g.Servers = []string{"b", "c"}
	check(Command{Action: "save_group", Group: g}, true)
}

func TestInvalidCandidateReason(t *testing.T) {
	s, _, _ := setup(t)
	p, err := s.Plan(ctx, Command{Action: "save_group", Group: &Group{Name: "First", Servers: []string{"a", "b"}, Timeout: 3, Fallback: "strict"}})
	if err != nil {
		t.Fatal(err)
	}
	p.Command.CandidateHash = "stale"
	if err = s.Commit(ctx, p.Command); !errors.Is(err, ErrCandidateChanged) {
		t.Fatal(err)
	}
}
