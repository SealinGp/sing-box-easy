package changes

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/compatibility"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestMigrationDiff(t *testing.T) {
	raw := []byte(`{"future":9007199254740999,"route":{"rules":[{"type":"logical","rules":[{"fallback_delay":300000001}]},{"action":"route-options","fallback_delay":2000},{"action":"reject","fallback_delay":4}]},"dns":{"independent_cache":true},"experimental":{"cache_file":{"enabled":true,"store_rdrc":true,"rdrc_timeout":"30m","path":"sensitive"}}}`)
	for _, tc := range []struct {
		source, choice string
		count          int
		want           string
	}{
		{"numeric_delay", "", 2, `"300.000001ms"`},
		{"store_rdrc", "preserve", 2, `"enabled": true`},
		{"store_rdrc", "persist", 3, `"store_dns": true`},
		{"independent_cache", "", 1, `"dns": {}`},
	} {
		p, out, err := migration(raw, Request{Mode: "migration", Source: tc.source, Choice: tc.choice, Revision: digest(raw)})
		diff, _ := json.Marshal(p)
		if err != nil || len(p.Edits) != tc.count || !strings.Contains(string(out), tc.want) || !strings.Contains(string(out), "9007199254740999") || bytes.Contains(diff, []byte("sensitive")) {
			t.Fatal(err, string(diff), string(out))
		}
		if tc.source == "numeric_delay" {
			if p.Edits[0].Path != "route.rules[0].rules[0].fallback_delay" {
				t.Fatal(p)
			}
			_, reverse, err := migration(out, Request{Mode: "migration", Source: "duration_delay", Revision: digest(out)})
			if err != nil || !bytes.Contains(reverse, []byte("300000001")) {
				t.Fatal(err, string(reverse))
			}
		}
	}
	for _, tc := range []struct{ source, choice, raw string }{
		{"store_rdrc", "", string(raw)},
		{"store_rdrc", "persist", strings.Replace(string(raw), `"enabled"`, `"store_dns":false,"enabled"`, 1)},
		{"independent_cache", "", `{"dns":{"independent_cache":true,"independent_cache":false}}`},
		{"numeric_delay", "", `{"route":{"rules":[{"fallback_delay":9223372036854775808}]}}`},
		{"duration_delay", "", `{"route":{"rules":[{"fallback_delay":"secret"}]}}`},
		{"dns_strategy", "", string(raw)},
	} {
		if _, _, err := migration([]byte(tc.raw), Request{Mode: "migration", Source: tc.source, Choice: tc.choice, Revision: digest([]byte(tc.raw))}); err == nil {
			t.Fatal(tc)
		}
	}
}

func TestMigrationGuardedSave(t *testing.T) {
	ctx := context.Background()
	s, r, h := fixture(t)
	raw := []byte(`{"dns":{"independent_cache":true},"route":{"rules":[{"fallback_delay":300000000}]}}`)
	if err := os.WriteFile(s.manager.GetConfigPath(), raw, 0600); err != nil {
		t.Fatal(err)
	}
	req := Request{Mode: "migration", Source: "independent_cache", Revision: digest(raw)}
	p, err := s.Preview(ctx, 1, req)
	if err != nil || p.ID == "" || p.Manual || h.raw != nil {
		t.Fatal(p, err)
	}
	if _, err = s.Commit(ctx, 2, p.ID, false); err != errStale {
		t.Fatal(err)
	}
	status, err := s.Commit(ctx, 1, p.ID, false)
	if err != nil || status.State != "pending" || r.starts != 0 || !bytes.Equal(h.raw, raw) {
		t.Fatal(status, err)
	}
	req.Revision = p.Candidate
	req.Source = "numeric_delay"
	p, err = s.Preview(ctx, 1, req)
	if err != nil || p.ID == "" {
		t.Fatal(p, err)
	}
	if _, err = s.Commit(ctx, 1, p.ID, false); err != errStale {
		t.Fatal(err)
	}
	r.info.Running = true
	r.info.PID = 77
	r.info.StartedAtUnix = 99
	current, err := s.Current(ctx, 1)
	if err != nil || current.State != "stale" {
		t.Fatal(current, err)
	}
	if _, err = s.Commit(ctx, 1, p.ID, false); err != errRuntime {
		t.Fatal(err)
	}
	p, err = s.Preview(ctx, 1, req)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Commit(ctx, 1, p.ID, false); err != nil {
		t.Fatal(err)
	}
	if digest(h.raw) != req.Revision {
		t.Fatal("wrong backup")
	}
}

func TestReleaseMigration(t *testing.T) {
	for _, v := range matrixVersions(t, false) {
		t.Run(v, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.json")
			s := New(config.NewManager(path, filepath.Join(os.Getenv("SBE_TEST_CORE_DIR"), "sing-box-"+v), ""), &fakeRuntime{}, nil)
			entry, _ := compatibility.Reviewed(v)
			for _, tc := range []struct {
				source, choice, raw string
				supported, manual   bool
			}{
				{"independent_cache", "", `{"dns":{"independent_cache":true}}`, true, false},
				{"store_rdrc", "persist", `{"experimental":{"cache_file":{"enabled":true,"store_rdrc":true}}}`, true, false},
				{"numeric_delay", "", `{"route":{"rules":[{"action":"route-options","fallback_delay":300000000}]}}`, entry.DurationDelay, !entry.NumericDelay},
				{"duration_delay", "", `{"route":{"rules":[{"action":"route-options","fallback_delay":"300ms"}]}}`, !entry.DurationDelay, true},
			} {
				raw := []byte(tc.raw)
				if err := os.WriteFile(path, raw, 0600); err != nil {
					t.Fatal(err)
				}
				p, err := s.Preview(context.Background(), 1, Request{Mode: "migration", Source: tc.source, Choice: tc.choice, Revision: digest(raw)})
				if !tc.supported && err != nil && err.Error() == "unsupported" {
					continue
				}
				if err != nil || !tc.supported || p.Manual != tc.manual || (p.ID == "") != tc.manual {
					t.Fatal(tc.source, p, err)
				}
			}
		})
	}
}

func TestPendingClientCannotBeOverwrittenByAnotherClient(t *testing.T) {
	ctx := context.Background()
	s, _, h := fixture(t)
	first := preview(t, s)
	if _, err := s.Commit(ctx, 1, first.ID, true); err != nil {
		t.Fatal(err)
	}
	next, err := s.Preview(ctx, 1, Request{Mode: "client", Name: "another", Revision: first.Candidate})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Commit(ctx, 1, next.ID, true); err != errStale {
		t.Fatal(err)
	}
	if string(h.raw) != sample {
		t.Fatal("original backup replaced")
	}
}
