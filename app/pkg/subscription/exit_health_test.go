package subscription

import (
	"encoding/json"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/internal/probe"
	"strings"
	"testing"
	"time"
)

func TestExitHealth(t *testing.T) {
	snap := &probe.Snapshot{At: time.Unix(123, 0), Sample: probe.Sample{Reachable: 1, Total: 2, Skipped: 1},
		Results: []probe.NodeResult{{Tag: "one", DelayMs: 23}, {Tag: "two", Error: "private URL"}, {Tag: "three", Skipped: true}}}
	for tag, state := range map[string]string{"one": "reachable", "two": "failed", "three": "skipped", "other": "unknown"} {
		h := exitHealth(snap, tag)
		raw, _ := json.Marshal(h)
		if h.State != state || h.At != 123000 || h.Total != 2 || h.Reachable != 1 || h.Skipped != 1 || (h.DelayMS == 23) != (tag == "one") || strings.Contains(string(raw), "private") {
			t.Fatal(string(raw))
		}
	}
	if exitHealth(nil, "one") != nil {
		t.Fatal("invented a sample")
	}
}
