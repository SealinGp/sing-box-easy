package changes

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/compatibility"
	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

func matrixVersions(t *testing.T, advisory bool) []string {
	t.Helper()
	if os.Getenv("SBE_TEST_CORE_DIR") == "" {
		t.Skip("isolated release fixture only")
	}
	channel := os.Getenv("SBE_TEST_CHANNEL")
	versions := compatibility.FixtureVersions(os.Getenv("SBE_TEST_FULL") == "1", advisory && channel != "process")
	if channel == "advisory" {
		var selected []string
		for _, v := range versions {
			if entry, _ := compatibility.Reviewed(v); entry.Advisory {
				selected = append(selected, v)
			}
		}
		if len(selected) == 0 {
			t.Fatal("empty advisory matrix")
		}
		return selected
	}
	return versions
}

func TestReleaseCapabilities(t *testing.T) {
	for _, v := range matrixVersions(t, true) {
		t.Run(v, func(t *testing.T) {
			bin := filepath.Join(os.Getenv("SBE_TEST_CORE_DIR"), "sing-box-"+v)
			profile := core.Inspect(context.Background(), core.NewBinaryCoreAdapter(bin))
			if profile.Version != v || profile.Arch != runtime.GOARCH || profile.SHA256 == "" {
				t.Fatal(profile)
			}
			t.Logf("binary %s %s/%s tags=%v", profile.SHA256, profile.OS, profile.Arch, profile.Tags)
			entry, _ := compatibility.Reviewed(v)
			for _, tc := range []struct {
				name, rule string
				valid      bool
			}{
				{"baseline", `{"action":"reject","port":443}`, true},
				{"direct", `{"action":"direct","port":443}`, entry.DirectAction},
				{"numeric", `{"action":"route-options","fallback_delay":300000000}`, entry.NumericDelay},
				{"duration", `{"action":"route-options","fallback_delay":"300ms"}`, entry.DurationDelay},
				{"missing", `{"outbound":"absent","port":443}`, !entry.RejectMissing},
			} {
				t.Run(tc.name, func(t *testing.T) {
					path := filepath.Join(t.TempDir(), "config.json")
					if err := os.WriteFile(path, []byte(fmt.Sprintf(`{"outbounds":[{"type":"direct","tag":"direct"}],"route":{"rules":[%s]}}`, tc.rule)), 0600); err != nil {
						t.Fatal(err)
					}
					output, err := exec.Command(bin, "check", "-c", path).CombinedOutput()
					if (err == nil) != tc.valid {
						t.Fatalf("check accepted=%v want=%v %s", err == nil, tc.valid, output)
					}
				})
			}
		})
	}
}

func TestReleaseReconciliation(t *testing.T) {
	if len(matrixVersions(t, false)) == 0 {
		t.Fatal("empty matrix")
	}
	if err := logger.Init("error"); err != nil {
		t.Fatal(err)
	}
	for _, v := range matrixVersions(t, false) {
		t.Run(v, func(t *testing.T) {
			raw := []byte(`{"outbounds":[{"type":"socks","server":"127.0.0.1","server_port":23456,"tag":"old | feed"},{"type":"selector","tag":"group","outbounds":["old | feed"],"default":"old | feed"}],"route":{"rules":[{"port":443,"outbound":"old | feed"}],"final":"group"}}`)
			path := filepath.Join(t.TempDir(), "config.json")
			if err := os.WriteFile(path, raw, 0600); err != nil {
				t.Fatal(err)
			}
			m := config.NewManager(path, filepath.Join(os.Getenv("SBE_TEST_CORE_DIR"), "sing-box-"+v), "")
			m.SetVersionStore(&history{})
			err := outbounds.NewReconciler(m, nil).Apply(context.Background(), "feed", func(cfg *config.SingBoxConfig) outbounds.Changes {
				n := cfg.Outbounds[0]
				n.Tag = "new | feed"
				return outbounds.Changes{Update: map[string]config.Outbound{"old | feed": n}}
			})
			if err != nil {
				t.Fatal(err)
			}
			doc, err := m.GetConfigDocument()
			if err != nil || strings.Count(string(doc.Raw), "new | feed") != 4 || strings.Contains(string(doc.Raw), "old | feed") {
				t.Fatal(err, string(doc.Raw))
			}
			if err := m.RollbackToVersion(1); err != nil {
				t.Fatal(err)
			}
			doc, err = m.GetConfigDocument()
			if err != nil || digest(doc.Raw) != digest(raw) {
				t.Fatal("restore failed", err)
			}
		})
	}
}

// This fixture is launched in a private Podman container with a dedicated
// service definition. Never select the host's init backend from a unit test.
func TestIsolatedManager(t *testing.T) {
	kind := os.Getenv("SBE_TEST_MANAGER")
	if kind == "" {
		t.Skip("requires disposable service manager")
	}
	if _, err := os.Stat("/run/.containerenv"); err != nil || os.Getenv("SBE_ISOLATED_PROCESS_TEST") != "1" || (kind != "systemd" && kind != "procd") {
		t.Fatal("unsafe environment")
	}
	if err := logger.Init("error"); err != nil {
		t.Fatal(err)
	}
	const path = "/qa/config.json"
	const bin = "/qa/sing-box"
	m := config.NewManager(path, bin, "")
	store := &history{}
	m.SetVersionStore(store)
	raw := []byte(`{"outbounds":[{"type":"direct","tag":"default"}]}`)
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	c := singbox.NewController(m, bin)
	if c.BackendKind() != kind {
		t.Fatalf("got %s", c.BackendKind())
	}
	if err := c.Start(); err != nil {
		t.Fatal(err)
	}
	defer c.Stop()
	verify := func(want string) {
		t.Helper()
		time.Sleep(time.Second)
		if r := c.Revisions(0); r.State != "applied" || r.Active != want {
			info, _ := c.Info()
			args, _ := os.ReadFile(fmt.Sprintf("/proc/%d/cmdline", info.PID))
			t.Fatalf("expected applied: %+v launch=%+v pid=%d matched=%v args=%q", r, r.LastLaunch, info.PID, c.MatchesProcess(info.PID), args)
		}
	}
	verify(digest(raw))
	next := []byte(`{"log":{"level":"error"},"outbounds":[{"type":"direct","tag":"default"}]}`)
	if err := m.SaveRawConfig(context.Background(), next); err != nil {
		t.Fatal(err)
	}
	if r := c.Revisions(0); r.State != "pending" {
		t.Fatal(r)
	}
	if err := c.Restart(); err != nil {
		t.Fatal(err)
	}
	verify(digest(next))
	if err := m.RollbackToVersion(1); err != nil {
		t.Fatal(err)
	}
	if err := c.Restart(); err != nil {
		t.Fatal(err)
	}
	verify(digest(raw))
	if err := c.Stop(); err != nil {
		t.Fatal(err)
	}
	if r := c.Revisions(0); r.State != "stopped" {
		t.Fatal(r)
	}
}

func TestReleaseMixedDNS(t *testing.T) {
	for _, version := range matrixVersions(t, false) {
		t.Run(version, func(t *testing.T) {
			bin := filepath.Join(os.Getenv("SBE_TEST_CORE_DIR"), "sing-box-"+version)
			for _, tc := range []struct{ rule, marker string }{
				{`"query_type":"A","strategy":"ipv4_only"`, "strategy"},
				{`"ip_version":4,"ip_cidr":"192.0.2.0/24"`, "match_response"},
			} {
				file := filepath.Join(t.TempDir(), "config.json")
				raw := `{"dns":{"servers":[{"type":"local","tag":"local"}],"rules":[{` + tc.rule + `,"server":"local"}]}}`
				if err := os.WriteFile(file, []byte(raw), 0600); err != nil {
					t.Fatal(err)
				}
				ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
				out, err := exec.CommandContext(ctx, bin, "run", "-c", file).CombinedOutput()
				timedOut := ctx.Err() != nil
				cancel()
				if err == nil || timedOut || !strings.Contains(string(out), tc.marker) {
					t.Fatalf("expected startup conflict for %s, got %v %s", tc.rule, err, out)
				}
			}
		})
	}
}
