package trafficpolicy

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

func TestHiddenGroupMemberBlocksRemoval(t *testing.T) {
	service, m, _ := setup(t)
	addGroup(t, service, "team")
	before, _ := m.GetConfigDocument()
	after := []byte(strings.Replace(string(before.Raw), `{"type":"local","tag":"b"},`, "", 1))
	wantError := func(err error) {
		t.Helper()
		if err == nil || !strings.Contains(err.Error(), "team") {
			t.Fatal(err)
		}
	}
	wantError(service.SaveRaw(ctx, after, ""))
	wantError(m.UpdateConfigSection(ctx, "dns", func(_ json.RawMessage) (json.RawMessage, error) {
		return []byte(`{"servers":[{"tag":"a","type":"local"}]}`), nil
	}))
	current, _ := m.GetConfigDocument()
	if config.Fingerprint(current.Raw) != config.Fingerprint(before.Raw) {
		t.Fatal("lost group target")
	}
	owners, err := service.ManagedConsumers(before.Raw, dependency.DNS, "b")
	if err != nil || len(owners) != 1 {
		t.Fatal(err, owners)
	}
}
