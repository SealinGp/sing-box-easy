package changes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

// This exercises the real process backend. Use a fresh isolated container
// with no host PID namespace, no init service, and no external network.
func TestReleaseActivation(t *testing.T) {
	dir := os.Getenv("SBE_TEST_CORE_DIR")
	if dir == "" || os.Getenv("SBE_ISOLATED_PROCESS_TEST") != "1" {
		t.Skip("isolated process test only")
	}
	if _, err := os.Stat("/run/.containerenv"); err != nil {
		t.Skip("requires a disposable Podman container")
	}
	if err := logger.Init("error"); err != nil {
		t.Fatal(err)
	}
	for _, version := range matrixVersions(t, false) {
		t.Run(version, func(t *testing.T) {
			work := t.TempDir()
			binary := filepath.Join(work, "sing-box")
			if err := os.Symlink(filepath.Join(dir, "sing-box-"+version), binary); err != nil {
				t.Fatal(err)
			}
			var fail atomic.Bool
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if fail.Swap(false) {
					http.Error(w, "fixture unavailable", 503)
					return
				}
				fmt.Fprint(w, `{"version":3,"rules":[{"domain":["blocked.test"]}]}`)
			}))
			defer server.Close()
			socket, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			control := socket.Addr().String()
			socket.Close()
			raw, _ := json.Marshal(object{
				"experimental": object{"clash_api": object{"external_controller": control}},
				"outbounds": []object{
					{"type": "direct", "tag": "direct"},
					{"type": "direct", "tag": "second"},
					{"type": "selector", "tag": "download", "outbounds": []string{"direct", "second"}},
				},
				"route": object{"rule_set": []object{
					{"tag": "r", "type": "remote", "format": "source", "url": server.URL, "download_detour": "direct"},
					{"tag": "s", "type": "remote", "format": "source", "url": server.URL + "/group", "download_detour": "download"},
				}},
			})
			path := filepath.Join(work, "config.json")
			if err = os.WriteFile(path, raw, 0600); err != nil {
				t.Fatal(err)
			}
			m := config.NewManager(path, binary, "")
			m.SetVersionStore(&history{})
			c := singbox.NewController(m, binary)
			running, err := c.Status()
			if err != nil || running || c.BackendKind() != singbox.BackendProcess {
				t.Fatal("requires an empty process namespace")
			}
			assertServiceDuringCheck(t, c, "stopped")
			if err = c.Start(); err != nil {
				t.Fatal(err)
			}
			defer c.Stop()
			if rev := c.Revisions(0); rev.State != "applied" || rev.Active != digest(raw) {
				t.Fatalf("initial launch: %+v", rev)
			}
			assertServiceDuringCheck(t, c, "applied")
			s := New(m, c, nil)
			ctx := context.Background()
			for _, want := range []string{"rolled_back", "verified"} {
				p, err := s.Preview(ctx, 1, Request{Revision: digest(raw), Mode: "create", Source: "direct", Name: "rules"})
				if err != nil {
					t.Fatal("preview", err)
				}
				pending, err := s.Commit(ctx, 1, p.ID, true)
				if err != nil || pending.State != "pending" {
					t.Fatal("commit", pending, err)
				}
				if rev := c.Revisions(0); rev.State != "pending" || rev.Active != p.Revision || rev.Saved != p.Candidate {
					t.Fatalf("saved before restart: %+v", rev)
				}
				fail.Store(want == "rolled_back")
				st, err := s.Activate(ctx, 1, p.ID)
				if err != nil || st.State != want || st.PID == 0 {
					t.Fatal("activate", want, st, err)
				}
				if st.State == "verified" && !st.CheckedController {
					t.Fatal("unverified controller")
				}
				doc, err := m.GetConfigDocument()
				if err != nil || want == "rolled_back" && digest(doc.Raw) != digest(raw) || want == "verified" && digest(doc.Raw) != p.Candidate {
					t.Fatal("wrong file after activation")
				}
				// Recreate the panel objects and read the persisted launch evidence.
				fresh := singbox.NewController(config.NewManager(path, binary, ""), binary)
				if rev := fresh.Revisions(0); rev.State != "applied" || rev.Active != digest(doc.Raw) || rev.LastChange == nil || (want == "rolled_back" && rev.LastChange.Kind != "rollback") {
					t.Fatalf("after %s: %+v", want, rev)
				}
			}
			// Observe a live selector change after preview. Even with identical
			// file bytes, the download path is no longer the reviewed one.
			doc, err := m.GetConfigDocument()
			if err != nil {
				t.Fatal(err)
			}
			p, err := s.Preview(ctx, 1, Request{Revision: digest(doc.Raw), Mode: "inline", Source: "download"})
			if err != nil || p.Selected["download"] != "direct" {
				t.Fatal(p.Selected, err)
			}
			client, err := clashapi.NewFromValues(control, "")
			if err != nil {
				t.Fatal(err)
			}
			if err = client.SelectProxy(ctx, "download", "second"); err != nil {
				t.Fatal(err)
			}
			if _, err = s.Commit(ctx, 1, p.ID, false); !errors.Is(err, errRuntime) {
				t.Fatal("selector drift accepted", err)
			}
			after, err := m.GetConfigDocument()
			if err != nil || digest(after.Raw) != p.Revision {
				t.Fatal("unexpected file change")
			}
			if err = client.SelectProxy(ctx, "download", "direct"); err != nil {
				t.Fatal(err)
			}
			rename, err := s.Preview(ctx, 1, Request{Mode: "rename", Kind: "outbound", Revision: digest(after.Raw), Source: "direct", Name: "relay"})
			if err != nil || rename.Selected["download"] != "direct" {
				t.Fatal("rename preview", rename, err)
			}
			if _, err = s.Commit(ctx, 1, rename.ID, false); err != nil {
				t.Fatal(err)
			}
			if rev := c.Revisions(0); rev.State != "pending" || rev.Active != rename.Revision {
				t.Fatal(rev)
			}
			if status, err := s.Activate(ctx, 1, rename.ID); err != nil || status.State != "verified" {
				t.Fatal(status, err)
			}
			if rev := c.Revisions(0); rev.State != "applied" || rev.Active != rename.Candidate {
				t.Fatal(rev)
			}

		})
	}
}

// Keep a real validator alive on stdin until both lookups finish. This exercises
// the same process list as the dashboard without relying on a timing window.
func assertServiceDuringCheck(t *testing.T, c *singbox.Controller, state string) {
	t.Helper()
	before, err := c.Info()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(c.BinaryPath(), "check", "-c", "stdin")
	input, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		input.Close()
		if err := cmd.Wait(); err != nil {
			t.Errorf("validate on stdin: %v", err)
		}
	}()
	if _, err := input.Write([]byte("{}")); err != nil {
		t.Fatal(err)
	}
	during, err := c.Info()
	if err != nil || during.Running != before.Running || during.PID != before.PID {
		t.Errorf("check PID %d changed service status from %+v to %+v: %v", cmd.Process.Pid, before, during, err)
	}
	if rev := c.Revisions(0); rev.State != state {
		t.Errorf("check PID %d changed revision state from %s to %s", cmd.Process.Pid, state, rev.State)
	}
}

// Validate all three tag namespaces against a real parser with no service
// launch. Sharing the same spelling must never cross a namespace.
func TestReleaseRenames(t *testing.T) {
	dir := os.Getenv("SBE_TEST_CORE_DIR")
	if dir == "" || os.Getenv("SBE_ISOLATED_PROCESS_TEST") != "1" {
		t.Skip("isolated release test only")
	}
	if _, err := os.Stat("/run/.containerenv"); err != nil {
		t.Skip("requires a disposable Podman container")
	}
	for _, version := range matrixVersions(t, false) {
		t.Run(version, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "config.json")
			raw := []byte(`{
 "inbounds":[{"type":"mixed","tag":"same","listen":"127.0.0.1","listen_port":12457}],
 "outbounds":[{"type":"direct","tag":"same"}],
 "dns":{"servers":[{"type":"local","tag":"same"}],"rules":[{"inbound":["same"],"server":"same"}]},
 "route":{"rules":[{"inbound":"same","outbound":"same"}],"default_domain_resolver":{"server":"same"}}
}`)
			if err := os.WriteFile(path, raw, 0600); err != nil {
				t.Fatal(err)
			}
			m := config.NewManager(path, filepath.Join(dir, "sing-box-"+version), "")
			m.SetVersionStore(&history{})
			s := New(m, &fakeRuntime{}, nil)
			for _, kind := range []string{"dns", "inbound", "outbound"} {
				p, err := s.Preview(context.Background(), 1, Request{Kind: kind, Source: "same", Name: "updated-" + kind, Revision: digest(raw), Mode: "rename"})
				if err != nil || p.ID == "" || len(p.Edits) < 3 {
					t.Fatal(kind, p, err)
				}
			}
			doc, err := m.GetConfigDocument()
			if err != nil || digest(doc.Raw) != digest(raw) {
				t.Fatal("preview changed source")
			}
		})
	}
}
