package changes

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

const sample = `{"future":{"opaque":9007199254740999},"experimental":{"clash_api":{"external_ui_download_detour":"direct"}},"outbounds":[{"type":"direct","tag":"direct"},{"type":"direct","tag":"custom","connect_timeout":"4s"}],"inbounds":[{"type":"tun","route_address_set":["asia"]}],"dns":{"rules":[{"type":"logical","rules":[{"rule_set":"world"}]}]},"route":{"rule_set":[{"type":"remote","tag":["asia","world"],"url":"https://secret.example/{tag}","download_detour":"direct","initial_path":"private","update_interval":"6h"},{"type":"remote","tag":"other","download_detour":"custom"},{"type":"local","tag":"local","path":"private"},{"type":"remote","tag":"implicit","http_client":{}}],"rules":[{"rule_set":["asia"]}]}}`

func TestPreviewGraph(t *testing.T) {
	raw := []byte(sample)
	req := Request{Revision: digest(raw), Mode: "create", Source: "direct", Name: "rules-direct"}
	p, out, err := build(raw, req)
	if err != nil || !p.NewDefault || len(p.Inherited) != 1 || len(p.Edits) != 1 || len(p.Edits[0].Consumers) != 3 || len(p.Edits[0].Tags) != 2 {
		t.Fatalf("%+v %v", p, err)
	}
	data, _ := json.Marshal(p)
	if bytes.Contains(data, []byte("private")) || bytes.Contains(data, []byte("secret")) {
		t.Fatal("sensitive data in preview")
	}
	g, err := index(out)
	if err != nil || g.options.Default != req.Name || len(g.clients[req.Name]) != 2 || g.clients[req.Name]["engine"] != "go" {
		t.Fatal(string(out))
	}
	for _, s := range []string{"9007199254740999", "https://secret.example/{tag}", "initial_path", "6h", "external_ui_download_detour", "local", "custom"} {
		if !bytes.Contains(out, []byte(s)) {
			t.Fatal(s)
		}
	}
	first := obj(g.sets[0])
	if first["http_client"] != req.Name || first["download_detour"] != nil || obj(g.sets[1])["download_detour"] != "custom" {
		t.Fatal(string(out))
	}
	req.Revision = p.Candidate
	again, unchanged, err := build(out, req)
	if err != nil || !bytes.Equal(unchanged, out) || again.Candidate != p.Candidate {
		t.Fatal(err)
	}
	req.Mode = "inline"
	req.Source = "custom"
	_, next, err := build(out, req)
	g, _ = index(next)
	if err != nil || obj(obj(g.sets[1])["http_client"])["detour"] != "custom" {
		t.Fatal(err)
	}
}

func TestGraphHazards(t *testing.T) {
	for _, tc := range []struct{ extra, want string }{
		{`{"type":"selector","tag":"group","outbounds":[]}`, "empty_group"},
		{`{"type":"selector","tag":"group","outbounds":["group"]}`, "cycle"},
		{`{"type":"selector","tag":"group","outbounds":["absent"]}`, "missing_outbound"},
		{`{"type":"selector","tag":"group","default":"absent","outbounds":["direct"]}`, "missing_outbound"},
	} {
		raw := []byte(`{"outbounds":[{"tag":"direct","type":"direct"},` + tc.extra + `],"route":{"rule_set":[{"type":"remote","tag":"x","download_detour":"group"}]}}`)
		_, _, err := build(raw, Request{Revision: digest(raw), Source: "group", Mode: "inline"})
		if err == nil || err.Error() != tc.want {
			t.Errorf("%s: %v", tc.want, err)
		}
	}
	for _, tc := range []struct{ raw, mode, want string }{
		{strings.Replace(sample, `"initial_path"`, `"http_client":{"engine":"go"},"initial_path"`, 1), "inline", "conflict"},
		{strings.Replace(sample, `"future"`, `"http_clients":[{"tag":"a","engine":"go"}],"future"`, 1), "create", "client_taken"},
		{strings.Replace(sample, `"future"`, `"http_clients":[{"tag":"a","detour":"custom"}],"future"`, 1), "existing", "route_mismatch"},
		{sample, "existing", "missing_client"},
	} {
		raw := []byte(tc.raw)
		_, _, err := build(raw, Request{Revision: digest(raw), Source: "direct", Mode: tc.mode, Name: "a"})
		if err == nil || err.Error() != tc.want {
			t.Errorf("%s: %v", tc.want, err)
		}
	}
}

type history struct {
	config.VersionStore
	raw    []byte
	broken bool
}

func (h *history) Prune(int) error              { return nil }
func (h *history) Save(b []byte) (int64, error) { h.raw = bytes.Clone(b); return 1, nil }
func (h *history) Get(id int64) ([]byte, error) {
	if h.broken {
		return []byte("{}"), nil
	}
	return h.raw, nil
}

type fakeRuntime struct {
	info   singbox.ServiceInfo
	starts int
	run    func() error
}

func (f *fakeRuntime) MatchesProcess(int) bool            { return true }
func (f *fakeRuntime) Info() (singbox.ServiceInfo, error) { return f.info, nil }
func (f *fakeRuntime) WithLifecycle(cb func(func() error, func() error) error) error {
	return cb(func() error {
		f.starts++
		if f.run != nil {
			return f.run()
		}
		f.info.Running = true
		f.info.PID++
		return nil
	}, func() error { f.info = singbox.ServiceInfo{}; return nil })
}

type metadataStub struct{ revision string }

func (m *metadataStub) MetadataRevision() (string, error) { return m.revision, nil }
func fixture(t *testing.T) (*Service, *fakeRuntime, *history) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("POSIX executable")
	}
	dir := t.TempDir()
	file := filepath.Join(dir, "config.json")
	binary := filepath.Join(dir, "binary")
	if err := os.WriteFile(file, []byte(sample), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(binary, []byte("#!/bin/sh\ncase $1 in\nversion) echo 'sing-box version 1.14.7';;\ncheck) echo 'WARN signed token';;\n*) exit 1;;\nesac\n"), 0700); err != nil {
		t.Fatal(err)
	}
	m := config.NewManager(file, binary, "")
	h := &history{}
	m.SetVersionStore(h)
	r := &fakeRuntime{}
	return New(m, r, &metadataStub{"a"}), r, h
}
func preview(t *testing.T, s *Service) Preview {
	t.Helper()
	p, err := s.Preview(context.Background(), 1, Request{Revision: digest([]byte(sample)), Mode: "create", Name: "rules", Source: "direct"})
	if err != nil || p.Warnings != 1 || p.ID == "" {
		t.Fatal(p, err)
	}
	return p
}

func TestCommitGuards(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []string{"owner", "default", "expired", "document", "binary", "metadata", "backup", "journal", "service"} {
		t.Run(kind, func(t *testing.T) {
			s, r, h := fixture(t)
			plan := preview(t, s)
			owner := int64(1)
			accepted := true
			switch kind {
			case "owner":
				owner++
			case "default":
				accepted = false
			case "expired":
				s.now = func() time.Time { return time.Now().Add(time.Hour) }
			case "document":
				os.WriteFile(s.manager.GetConfigPath(), []byte("{}"), 0600)
			case "binary":
				f, _ := os.OpenFile(s.manager.BinaryPath(), os.O_APPEND|os.O_WRONLY, 0700)
				f.WriteString("\n# replacement")
				f.Close()
			case "metadata":
				s.policies.(*metadataStub).revision = "changed"
			case "backup":
				h.broken = true
			case "journal":
				os.WriteFile(s.path, []byte("{"), 0600)
			case "service":
				r.info = singbox.ServiceInfo{Running: true, PID: 23}
			}
			before, _ := s.manager.GetConfigDocument()
			if _, err := s.Commit(ctx, owner, plan.ID, accepted); err == nil {
				t.Fatal("unguarded commit")
			}
			after, _ := s.manager.GetConfigDocument()
			if !bytes.Equal(before.Raw, after.Raw) || r.starts != 0 {
				t.Fatal("unexpected mutation")
			}
		})
	}
}

func TestRecovery(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []string{"success", "rollback", "newer", "stale", "broken", "prior-running", "interrupted"} {
		t.Run(kind, func(t *testing.T) {
			s, r, h := fixture(t)
			if kind == "prior-running" {
				r.info = singbox.ServiceInfo{Running: true, PID: 43}
			}
			p := preview(t, s)
			state, err := s.Commit(ctx, 1, p.ID, true)
			if err != nil || state.State != "pending" || r.starts != 0 || string(h.raw) != sample {
				t.Fatal(state, err)
			}
			if _, err = s.Commit(ctx, 1, p.ID, true); err == nil {
				t.Fatal("reused")
			}
			if _, err = s.Activate(ctx, 2, p.ID); err == nil {
				t.Fatal("wrong operator")
			}
			s = New(s.manager, r, s.policies)
			current, err := s.Current(ctx, 1)
			if err != nil || current.State != "pending" {
				t.Fatal(current, err)
			}
			switch kind {
			case "interrupted":
				doc, _ := s.manager.GetConfigDocument()
				j, _ := s.read(doc.Raw)
				j.State = "preparing"
				s.persist(j)
				if status, _ := s.Current(ctx, 1); status.State != "pending" {
					t.Fatal(status)
				}
				j.State = "starting"
				s.persist(j)
			case "broken":
				h.broken = true
			case "stale":
				os.WriteFile(s.manager.GetConfigPath(), []byte("{}"), 0600)
			case "rollback", "newer", "prior-running":
				r.run = func() error {
					if kind == "newer" {
						os.WriteFile(s.manager.GetConfigPath(), []byte("{}"), 0600)
					}
					if r.starts == 1 {
						return errors.New("private failure")
					}
					r.info.PID++
					return nil
				}
			}
			status, err := s.Activate(ctx, 1, p.ID)
			doc, _ := s.manager.GetConfigDocument()
			switch kind {
			case "interrupted", "broken", "stale":
				if err == nil || r.starts != 0 {
					t.Fatal(status, err)
				}
			case "success":
				if err != nil || status.State != "verified" || digest(doc.Raw) != p.Candidate {
					t.Fatal(status, err)
				}
			case "newer":
				if err != nil || status.State != "failed" || string(doc.Raw) != "{}" {
					t.Fatal(status, err)
				}
			default:
				if err != nil || status.State != "rolled_back" || string(doc.Raw) != sample || status.Failure != "restart_failed" {
					t.Fatal(status, err)
				}
			}
		})
	}
}

func TestSelectorDrift(t *testing.T) {
	var change atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/version" {
			fmt.Fprint(w, `{"version":"sing-box 1.14.7"}`)
			return
		}
		selected := "a"
		if change.Load() {
			selected = "b"
		}
		fmt.Fprintf(w, `{"proxies":{"group":{"name":"group","all":["a","b"],"now":%q}}}`, selected)
	}))
	defer server.Close()
	s, r, _ := fixture(t)
	r.info = singbox.ServiceInfo{Running: true, PID: 22}
	doc := []byte(fmt.Sprintf(`{"experimental":{"clash_api":{"external_controller":%q}},"outbounds":[{"type":"selector","tag":"group","outbounds":["a","b"]},{"tag":"a","type":"direct"},{"tag":"b","type":"direct"}],"route":{"rule_set":[{"type":"remote","tag":"x","download_detour":"group"}]}}`, strings.TrimPrefix(server.URL, "http://")))
	os.WriteFile(s.manager.GetConfigPath(), doc, 0600)
	p, err := s.Preview(context.Background(), 1, Request{Revision: digest(doc), Mode: "inline", Source: "group"})
	if err != nil || p.Selected["group"] != "a" {
		t.Fatal(p, err)
	}
	change.Store(true)
	if _, err = s.Commit(context.Background(), 1, p.ID, true); !errors.Is(err, errRuntime) {
		t.Fatal(err)
	}
	change.Store(false)
	if _, err = s.Commit(context.Background(), 1, p.ID, true); err != nil {
		t.Fatal(err)
	}
	change.Store(true)
	if state, err := s.Current(context.Background(), 1); err != nil || state.State != "stale" {
		t.Fatal(state, err)
	}
	if _, err = s.Activate(context.Background(), 1, p.ID); !errors.Is(err, errRuntime) || r.starts != 0 {
		t.Fatal(err)
	}
}

func TestPreventUnreviewedChanges(t *testing.T) {
	for _, bad := range []string{
		`{"route":{}, "route":{}}`,
		`{"future":[{"opaque":true,"o\u0070aque":false}]}`,
		`{}{}`,
		`{"route":`,
	} {
		if _, err := index([]byte(bad)); err == nil {
			t.Fatal("ambiguous document accepted", bad)
		}
	}
	raw := []byte(`{"services":[{"type":"api","dashboard":{}}],"certificate_providers":[{"type":"acme"}],"route":{"rule_set":[{"type":"remote","tag":"inherited"},{"type":"remote","tag":"own","http_client":{"engine":"go"}}]}}`)
	p, _, err := build(raw, Request{Revision: digest(raw), Mode: "client", Name: "created"})
	if err != nil || !p.NewDefault || len(p.Inherited) != 1 || p.Inherited[0] != "route.rule_set[0]" {
		t.Fatal(p, err)
	}
}

// Simulate a supervisor replacing the first process during the stability wait.
type replacedRuntime struct {
	*fakeRuntime
	probes int
}

func (r *replacedRuntime) Info() (singbox.ServiceInfo, error) {
	if r.starts > 0 {
		r.probes++
		if r.probes == 2 {
			r.info.PID++
		}
	}
	return r.info, nil
}

func TestExternalRestartSuppressesRecovery(t *testing.T) {
	service, r, _ := fixture(t)
	service.runtime = &replacedRuntime{fakeRuntime: r}
	plan := preview(t, service)
	ctx := context.Background()
	if _, err := service.Commit(ctx, 1, plan.ID, true); err != nil {
		t.Fatal(err)
	}
	state, err := service.Activate(ctx, 1, plan.ID)
	if err != nil || state.State != "failed" || state.Failure != "health_failed" || r.starts != 1 || !r.info.Running {
		t.Fatal("service changed during verification", state, err)
	}
	doc, err := service.manager.GetConfigDocument()
	if err != nil || digest(doc.Raw) != plan.Candidate {
		t.Fatal("overwrote externally activated configuration")
	}
}

func TestFailedRestartDoesNotTakeOwnershipOfNewProcess(t *testing.T) {
	for _, previous := range []int{0, 43} {
		s, r, _ := fixture(t)
		r.info = singbox.ServiceInfo{Running: previous > 0, PID: previous, StartedAtUnix: int64(previous)}
		ctx := context.Background()
		p := preview(t, s)
		if _, err := s.Commit(ctx, 1, p.ID, true); err != nil {
			t.Fatal(err)
		}
		r.run = func() error {
			r.info = singbox.ServiceInfo{Running: true, PID: 87, StartedAtUnix: 999}
			return errors.New("start refused")
		}
		status, err := s.Activate(ctx, 1, p.ID)
		doc, _ := s.manager.GetConfigDocument()
		if err != nil || status.State != "failed" || r.starts != 1 || r.info.PID != 87 || !r.info.Running || digest(doc.Raw) != p.Candidate {
			t.Fatal(status, r.info, err)
		}
	}
}
