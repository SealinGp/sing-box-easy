package singbox

import (
	"os"
	"path/filepath"
	"testing"
)

func TestMatchesOnlyManagedDocument(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	if err := os.WriteFile(path, []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		args []string
		want bool
	}{
		{[]string{"run", "-c", path}, true},
		{[]string{"run", "--config=" + path}, true},
		{[]string{"run", "-c", "config.json"}, true},
		{[]string{"run", "-C", dir}, true},
		{[]string{"run", "--config-directory=" + dir}, true},
		{[]string{"run", "-c", "other.json"}, false},
		{[]string{"run", "-c", path, "-c", "other.json"}, false},
		{[]string{"run", "-C", dir, "-c", path}, false},
		{[]string{"run", "-c"}, false},
		{[]string{"run"}, false},
	} {
		if matchesConfig(tc.args, path, dir) != tc.want {
			t.Errorf("unexpected match for %v", tc.args)
		}
	}
	if err := os.WriteFile(filepath.Join(dir, "another.json"), []byte("{}"), 0600); err != nil {
		t.Fatal(err)
	}
	if matchesConfig([]string{"run", "-C", dir}, path, dir) {
		t.Fatal("directory contains other configuration files")
	}
}
