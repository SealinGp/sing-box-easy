package changes

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

// Run only in a disposable network namespace with trusted release binaries.
// No customer document, cache, service manager or upstream network is used.
func TestReleaseDownloads(t *testing.T) {
	dir := os.Getenv("SBE_TEST_CORE_DIR")
	if dir == "" {
		t.Skip("set SBE_TEST_CORE_DIR inside an isolated release test container")
	}
	for _, version := range matrixVersions(t, true) {
		t.Run(version, func(t *testing.T) {
			binary := filepath.Join(dir, "sing-box-"+version)
			var hits atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				hits.Add(1)
				fmt.Fprint(w, `{"version":3,"rules":[{"domain":["blocked.test"]}]}`)
			}))
			defer server.Close()
			socket, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			control := socket.Addr().String()
			socket.Close()
			work := t.TempDir()
			file := filepath.Join(work, "config.json")
			var remote []object
			for i := 0; i < 26; i++ {
				remote = append(remote, object{"tag": fmt.Sprintf("s%d", i), "type": "remote", "url": fmt.Sprintf("%s/%d", server.URL, i), "format": "source", "download_detour": "plain", "update_interval": "4s"})
			}
			original := object{"log": object{"level": "info"}, "experimental": object{"clash_api": object{"external_controller": control}, "cache_file": object{"enabled": true, "path": filepath.Join(work, "cache.db")}}, "dns": object{"servers": []object{{"type": "hosts", "tag": "local", "predefined": object{"fixture.test": "192.0.2.44"}}}}, "outbounds": []object{{"type": "direct", "tag": "plain"}}, "route": object{"rule_set": remote, "rules": []object{{"rule_set": "s0", "action": "reject"}}}}
			raw, _ := json.Marshal(original)
			p, candidate, err := build(raw, Request{Revision: digest(raw), Mode: "create", Source: "plain", Name: "rules-direct"})
			if err != nil || len(p.Edits) != 26 {
				t.Fatal(err)
			}
			if err = os.WriteFile(file, candidate, 0600); err != nil {
				t.Fatal(err)
			}
			check := exec.Command(binary, "check", "-c", file)
			check.Dir = work
			if out, err := check.CombinedOutput(); err != nil {
				t.Fatal(err, string(out))
			}
			client, err := clashapi.NewFromValues(control, "")
			if err != nil {
				t.Fatal(err)
			}
			for _, cold := range []bool{true, false} {
				func() {
					cmd := exec.Command(binary, "run", "-c", file)
					cmd.Dir = work
					cmd.Stderr = os.Stderr
					if err := cmd.Start(); err != nil {
						t.Fatal(err)
					}
					defer func() { cmd.Process.Signal(os.Interrupt); cmd.Wait() }()
					ctx, cancel := context.WithTimeout(context.Background(), 9*time.Second)
					defer cancel()
					for client.RunningVersion(ctx) != version {
						if ctx.Err() != nil {
							t.Fatal("no running controller", hits.Load())
						}
						time.Sleep(50 * time.Millisecond)
					}
					var answer struct{ Answer []struct{ Data string } }
					if err := client.Get(ctx, "/dns/query?name=fixture.test&type=A", &answer); err != nil || len(answer.Answer) == 0 || !strings.Contains(answer.Answer[0].Data, "192.0.2.44") {
						t.Fatal(err, answer)
					}
					if rules, err := client.Rules(ctx); err != nil || len(rules) != 1 || !strings.Contains(rules[0].Payload, "s0") {
						t.Fatal("missing active route", err, rules)
					}
					if hits.Load() != 26 {
						t.Fatalf("cold=%t downloads before refresh %d", cold, hits.Load())
					}
					if !cold {
						for hits.Load() < 52 {
							if ctx.Err() != nil {
								t.Fatal("scheduled refresh missing", hits.Load())
							}
							time.Sleep(50 * time.Millisecond)
						}
					}
				}()
			}
		})
	}
}
