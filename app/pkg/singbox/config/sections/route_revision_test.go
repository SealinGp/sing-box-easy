package sections

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestRuleSetStaleEditorCannotUndoMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	legacy := []byte(`{"type":"remote","tag":"x","download_detour":"plain"}`)
	if ruleSetRevision(legacy) != ruleSetRevision([]byte(`{ "download_detour":"plain","tag":"x","type":"remote"}`)) {
		t.Fatal("unstable revision")
	}
	migrated := `{"route":{"rule_set":[{"tag":"x","type":"remote","http_client":{"engine":"go"}}]}}`
	if err := os.WriteFile(path, []byte(migrated), 0600); err != nil {
		t.Fatal(err)
	}
	s := New(config.NewManager(path, "absent", ""))
	if _, err := s.UpdateRuleSetIfCurrent(context.Background(), legacy, "x", ruleSetRevision(legacy)); err == nil || err.Error() != "rule_set_changed" {
		t.Fatal(err)
	}
	if raw, _ := os.ReadFile(path); string(raw) != migrated {
		t.Fatal("changed saved file")
	}
}
