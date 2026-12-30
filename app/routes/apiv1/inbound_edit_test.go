package apiv1

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"

	configpkg "github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/cloudwego/hertz/pkg/app"
	"github.com/cloudwego/hertz/pkg/route/param"
)

const inboundDocument = `{
 "inbounds":[
  {"type":"mixed","tag":"192.0.2.1","listen":"192.0.2.1","listen_port":7001},
  {"type":"mixed","tag":"used","listen":"192.0.2.1","listen_port":7002,"future_option":1}],
 "outbounds":[{"type":"direct","tag":"direct"}],
 "route":{"rules":[{"inbound":"used","outbound":"direct"}]}}`

func inboundCall(t *testing.T, call func(*Handler) func(context.Context, *app.RequestContext), tag, body string) (BasicResponse[json.RawMessage], string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("test helper is a POSIX shell script")
	}
	dir := t.TempDir()
	binary, path := filepath.Join(dir, "sing-box"), filepath.Join(dir, "config.json")
	script := "#!/bin/sh\nif [ \"$1\" = version ]; then echo 'sing-box version 1.14.0'; fi\nexit 0\n"
	if err := os.WriteFile(binary, []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(inboundDocument), 0o600); err != nil {
		t.Fatal(err)
	}
	handler := testHandler(&Handler{configManager: configpkg.NewManager(path, binary, "")})
	c := app.NewContext(1)
	c.Params = param.Params{{Key: "tag", Value: tag}}
	c.Request.SetBody([]byte(body))
	call(handler)(context.Background(), c)
	var response BasicResponse[json.RawMessage]
	if err := json.Unmarshal(c.Response.Body(), &response); err != nil {
		t.Fatalf("%v: %s", err, c.Response.Body())
	}
	saved, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return response, string(saved)
}

func deleteInbound(h *Handler) func(context.Context, *app.RequestContext) { return h.DeleteInbound }
func updateInbound(h *Handler) func(context.Context, *app.RequestContext) { return h.UpdateInbound }

func TestDeleteInboundNamedAfterAnAddress(t *testing.T) {
	response, saved := inboundCall(t, deleteInbound, "192.0.2.1", "")
	if response.Code != CodeSuccess || strings.Contains(saved, "7001") || !strings.Contains(saved, "7002") {
		t.Fatalf("response = %+v, saved = %s", response, saved)
	}
}

func TestDeleteReferencedInboundNamesTheRule(t *testing.T) {
	response, saved := inboundCall(t, deleteInbound, "used", "")
	var data struct {
		Reason   string
		Problems []dependency.Problem
	}
	if err := json.Unmarshal(response.Data, &data); err != nil {
		t.Fatal(err)
	}
	if response.Code != CodeConfigError || data.Reason != "dependency_review" || len(data.Problems) != 1 ||
		data.Problems[0].Where != "route.rules[0].inbound" || data.Problems[0].Target.Tag != "used" {
		t.Fatalf("response = %+v, data = %+v", response, data)
	}
	if saved != inboundDocument {
		t.Fatal("a refused delete changed the config")
	}
}

func TestUpdateInboundRenames(t *testing.T) {
	const body = `{"type":"mixed","tag":"%s","listen":"192.0.2.1","listen_port":7009,"sniff":true}`
	response, saved := inboundCall(t, updateInbound, "used", strings.Replace(body, "%s", "office", 1))
	saved = strings.Join(strings.Fields(saved), "")
	if response.Code != CodeSuccess || !strings.Contains(saved, `"inbound":"office"`) ||
		!strings.Contains(saved, `"tag":"office"`) || strings.Contains(saved, `"used"`) || !strings.Contains(saved, "7009") {
		t.Fatalf("response = %+v, saved = %s", response, saved)
	}
	if response, saved := inboundCall(t, updateInbound, "used", strings.Replace(body, "%s", "192.0.2.1", 1)); response.Code != CodeConflict || saved != inboundDocument {
		t.Fatalf("duplicate: %+v", response)
	}
	if response, _ := inboundCall(t, updateInbound, "absent", strings.Replace(body, "%s", "x", 1)); response.Code != CodeNotFound {
		t.Fatalf("missing: %+v", response)
	}
}
