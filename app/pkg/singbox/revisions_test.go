package singbox

import (
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"testing"
)

func TestCorrelateRevisionWithProcessAndConnection(t *testing.T) {
	launch := config.RevisionEvent{Kind: "restart", At: 2000, Started: 2, PID: 55, Revision: "old"}
	h := config.RevisionHistory{Launch: &launch, Events: []config.RevisionEvent{
		{Kind: "save", At: 1000, Revision: "old"}, launch,
		{Kind: "save", At: 3000, Revision: "new"}, {Kind: "rollback", At: 4000, Revision: "old"},
	}}
	info := ServiceInfo{Running: true, PID: 55, StartedAtUnix: 2}
	matches := func(pid int) bool { return pid == 55 }
	r := correlateRevisions(h, "new", 2500, info, nil, matches)
	if r.State != "pending" || r.Active != "old" || r.Saved != "new" || r.LastChange.Revision != "old" || r.LastLaunch.PID != 55 {
		t.Fatal(r)
	}
	r = correlateRevisions(h, "old", 0, info, nil, matches)
	if r.State != "applied" || r.LastChange.Kind != "rollback" {
		t.Fatal(r)
	}
	for _, other := range []ServiceInfo{{Running: true, PID: 55, StartedAtUnix: 3}, {Running: true, PID: 56, StartedAtUnix: 2}, {}} {
		r = correlateRevisions(h, "old", 500, other, nil, matches)
		if r.Active != "" || r.State == "applied" || r.LastLaunch != nil || r.LastChange != nil {
			t.Fatal(r)
		}
	}
	if r := correlateRevisions(h, "old", 0, info, nil, func(int) bool { return false }); r.State != "unknown" {
		t.Fatal(r)
	}
}
