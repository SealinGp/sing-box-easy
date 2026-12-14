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
	for _, version := range []string{"1.14.0", "1.14.4", "1.14.5", "1.14.6", "1.14.7", "1.14.9"} {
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
			if err = c.Start(); err != nil {
				t.Fatal(err)
			}
			defer c.Stop()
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
		})
	}
}
