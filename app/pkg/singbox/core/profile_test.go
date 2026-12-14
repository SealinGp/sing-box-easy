package core

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestInspectCachesPerExecutableAndDetectsReplacement(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("POSIX test executable")
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "sing-box")
	counter := filepath.Join(dir, "schema-calls")
	install := func(tag string) {
		t.Helper()
		tmp := path + ".new"
		script := fmt.Sprintf(`#!/bin/sh
case "$1" in
version) echo 'sing-box version 1.15.0-beta.1+local'
echo 'Environment: go1.26 linux/arm64'
echo 'Tags: with_clash_api,%s';;
schema) echo x >> '%s'
echo '{"$defs":{"X":{"anyOf":[{"x-tag-reference":"%s"}]}}}';;
*) exit 1;;
esac`, tag, counter, tag)
		if err := os.WriteFile(tmp, []byte(script), 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(tmp, path); err != nil {
			t.Fatal(err)
		}
	}
	install("alpha")
	a := NewBinaryCoreAdapter(path)
	read := func() Build { return Inspect(context.Background(), a) }
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); read() }()
	}
	wg.Wait()
	first := read()
	if first.Version != "1.15.0-beta.1+local" || first.Prerelease != "beta.1" || first.Arch != "arm64" || first.OS != "linux" || len(first.Tags) != 2 || first.Schema == nil || first.Schema.References["alpha"] != 1 {
		t.Fatalf("profile %+v", first)
	}
	install("bravo")
	second := read()
	if second.SHA256 == first.SHA256 || second.Schema == nil || second.Schema.SHA256 == first.Schema.SHA256 || second.Schema.References["bravo"] != 1 {
		t.Fatalf("stale profile %+v", second)
	}
	calls, err := os.ReadFile(counter)
	if err != nil || string(calls) != "x\nx\n" {
		t.Fatalf("schema probes: %q %v", calls, err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if read().Version != "" {
		t.Fatal("missing binary inherited stale metadata")
	}
}

func TestSchemaLimitsAndNormalization(t *testing.T) {
	a := indexSchema([]byte(`{"$defs":{},"type":"object"}`))
	b := indexSchema([]byte(`{ "type":"object", "$defs": {} }`))
	if a == nil || b == nil || a.SHA256 != b.SHA256 {
		t.Fatal("unstable schema identity")
	}
	if indexSchema([]byte("invalid")) != nil {
		t.Fatal("invalid schema")
	}
	if runtime.GOOS == "windows" {
		t.Skip("POSIX test executable")
	}
	path := filepath.Join(t.TempDir(), "fixture")
	if err := os.WriteFile(path, []byte("#!/bin/sh\necho "+strings.Repeat("x", 100)+"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := boundedOutput(context.Background(), path, "schema", 12); err == nil {
		t.Fatal("oversized output")
	}
	if err := os.WriteFile(path, []byte("#!/bin/sh\nexec sleep 10\n"), 0700); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	if _, err := boundedOutput(ctx, path, "schema", 100); err == nil {
		t.Fatal("ignored deadline")
	}
}
