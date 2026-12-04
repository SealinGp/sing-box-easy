package install

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

func TestInstallStatusUsesConfiguredCore(t *testing.T) {
	dir := t.TempDir()
	pathDir := t.TempDir()
	t.Setenv("PATH", pathDir)
	testBinary := func(path, command string) {
		t.Helper()
		if err := os.WriteFile(path, []byte("#!/bin/sh\n"+command+"\n"), 0755); err != nil {
			t.Fatal(err)
		}
	}
	custom := filepath.Join(dir, "sing-box")
	testBinary(custom, `[ "$1" = version ] && echo 'sing-box version 1.14.0'`)
	testBinary(filepath.Join(pathDir, "sing-box"), `echo 'sing-box version 1.13.0'`)
	for _, tc := range []struct{ path, version string }{{custom, "1.14.0"}, {"", "1.13.0"}, {filepath.Join(dir, "missing"), ""}} {
		m := NewManager(nil, config.NewManager(filepath.Join(dir, "config.json"), tc.path, ""))
		got, version, err := m.GetInstallStatus(context.Background())
		if err != nil || got != (tc.version != "") || version != tc.version {
			t.Fatalf("path %q: got installed=%t version=%q err=%v", tc.path, got, version, err)
		}
	}
	testBinary(custom, "exit 1")
	m := NewManager(nil, config.NewManager(filepath.Join(dir, "config.json"), custom, ""))
	if _, _, err := m.GetInstallStatus(context.Background()); err == nil {
		t.Fatal("a failed version command was reported as a missing binary")
	}
}
