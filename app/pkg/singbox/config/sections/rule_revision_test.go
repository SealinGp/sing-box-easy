package sections

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestOrderedRuleRevisionCheckedInsideMutation(t *testing.T) {
	const before = `{"route":{"rules":[{"domain":"a"},{"domain":"b"}]},"dns":{"rules":[{"domain":"a"},{"domain":"b"}]}}`
	after := strings.NewReplacer(`"a"`, `"b"`, `"b"`, `"a"`).Replace(before)
	ctx := context.Background()
	file := filepath.Join(t.TempDir(), "config.json")
	service := New(config.NewManager(file, "no-core-should-be-called", ""))
	if err := os.WriteFile(file, []byte(before), 0600); err != nil {
		t.Fatal(err)
	}
	for _, read := range []func(context.Context) (any, error){service.GetRouteRules, service.GetDNSRules} {
		if err := os.WriteFile(file, []byte(before), 0600); err != nil {
			t.Fatal(err)
		}
		snapshot, err := read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		rev := snapshot.(map[string]any)["revision"].(string)
		if rev == "" {
			t.Fatal(snapshot)
		}
		if err := os.WriteFile(file, []byte(after), 0600); err != nil {
			t.Fatal(err)
		}
		check := func(_ any, err error) {
			t.Helper()
			if err == nil || !strings.Contains(err.Error(), "rules changed") {
				t.Fatal(err)
			}
		}
		order := []byte(`{"order":[1,0]}`)
		body := []byte(`{"domain":"updated"}`)
		check(service.ReorderDNSRules(ctx, order, rev))
		check(service.ReorderRouteRules(ctx, order, rev))
		check(service.DeleteDNSRule(ctx, "0", rev))
		check(service.DeleteRouteRule(ctx, "0", rev))
		check(service.UpdateDNSRule(ctx, body, "0", rev))
		check(service.UpdateRouteRule(ctx, body, "0", rev))
		got, _ := os.ReadFile(file)
		if string(got) != after {
			t.Fatal("stale mutation changed the file")
		}
	}
}
