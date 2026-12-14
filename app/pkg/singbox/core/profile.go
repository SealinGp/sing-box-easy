package core

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

// Build describes one observation. Missing fields have not been measured.
// In particular the installed file cannot identify an already running process.
type Build struct {
	Version    string       `json:"version"`
	Prerelease string       `json:"prerelease,omitempty"`
	Source     string       `json:"source"`
	OS         string       `json:"os,omitempty"`
	Arch       string       `json:"arch,omitempty"`
	Tags       []string     `json:"tags,omitempty"`
	SHA256     string       `json:"sha256,omitempty"`
	Schema     *SchemaIndex `json:"schema,omitempty"`
	Operations []string     `json:"operations,omitempty"`
}

type SchemaIndex struct {
	SHA256      string         `json:"sha256"`
	Definitions int            `json:"definitions"`
	References  map[string]int `json:"references"`
}

func Describe(version, source string) Build {
	release, _, _ := strings.Cut(strings.TrimPrefix(version, "v"), "+")
	_, prerelease, _ := strings.Cut(release, "-")
	return Build{Version: version, Source: source, Prerelease: prerelease}
}

type profileCache struct {
	mu    sync.Mutex
	file  os.FileInfo
	build Build
}

func sameFile(a, b os.FileInfo) bool {
	return a != nil && b != nil && os.SameFile(a, b) && a.Size() == b.Size() && a.ModTime() == b.ModTime() && a.Mode() == b.Mode()
}

// Inspect only accepts the adapter configured at startup. Preview targets
// never supply a command, executable path or command line arguments.
func Inspect(ctx context.Context, adapter CoreAdapter) Build {
	if binary, ok := adapter.(*binaryCoreAdapter); ok {
		return binary.inspect(ctx)
	}
	version, err := adapter.Version(ctx)
	if err != nil {
		return Build{Source: "unavailable"}
	}
	return Describe(version.Raw, "adapter")
}

func (a *binaryCoreAdapter) inspect(ctx context.Context) Build {
	cache := &a.profile
	cache.mu.Lock()
	defer cache.mu.Unlock()
	missing := Build{Source: "unavailable"}
	path, err := exec.LookPath(a.path)
	if err != nil {
		return missing
	}
	stat, err := os.Stat(path)
	if err != nil || !stat.Mode().IsRegular() {
		return missing
	}
	if sameFile(stat, cache.file) {
		return cache.build
	}
	version, err := boundedOutput(ctx, path, "version", 64<<10)
	if err != nil {
		return missing
	}
	parsed, err := ParseCoreVersion(string(version))
	if err != nil {
		return missing
	}
	build := Describe(parsed.Raw, "executable")
	build.Operations = []string{"version"}
	for _, line := range strings.Split(string(version), "\n") {
		key, value, _ := strings.Cut(line, ":")
		switch key {
		case "Environment":
			parts := strings.Fields(value)
			if len(parts) > 0 {
				build.OS, build.Arch, _ = strings.Cut(parts[len(parts)-1], "/")
			}
		case "Tags":
			build.Tags = strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == ' ' || r == '\r' })
		}
	}
	if file, err := os.Open(path); err == nil {
		hash := sha256.New()
		_, readErr := io.Copy(hash, file)
		file.Close()
		if readErr == nil {
			build.SHA256 = fmt.Sprintf("%x", hash.Sum(nil))
		}
	}
	if raw, err := boundedOutput(ctx, path, "schema", 4<<20); err == nil {
		build.Schema = indexSchema(raw)
		if build.Schema != nil {
			build.Operations = append(build.Operations, "schema")
		}
	}
	// Never associate a version read before a replacement with the new schema.
	current, err := os.Stat(path)
	if err != nil || !sameFile(stat, current) {
		return missing
	}
	if ctx.Err() == nil {
		cache.file, cache.build = stat, build
	}
	return build
}

// Refuse oversized output while it is streaming. Returning an error from
// Write closes the pipe. The deadline also bounds a child ignoring SIGPIPE.
type limitedBuffer struct {
	data  bytes.Buffer
	limit int
}

func (b *limitedBuffer) Write(p []byte) (int, error) {
	if len(p) > b.limit-b.data.Len() {
		return 0, errors.New("core output too large")
	}
	return b.data.Write(p)
}

func boundedOutput(parent context.Context, path, arg string, limit int) ([]byte, error) {
	ctx, cancel := context.WithTimeout(parent, 3*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, path, arg)
	cmd.WaitDelay = 200 * time.Millisecond
	buf := &limitedBuffer{limit: limit}
	cmd.Stdout = buf
	if err := cmd.Run(); err != nil {
		return nil, err
	}
	return buf.data.Bytes(), nil
}

func indexSchema(raw []byte) *SchemaIndex {
	var schema map[string]any
	if json.Unmarshal(raw, &schema) != nil {
		return nil
	}
	defs, ok := schema["$defs"].(map[string]any)
	if !ok {
		return nil
	}
	canonical, err := json.Marshal(schema)
	if err != nil {
		return nil
	}
	index := &SchemaIndex{SHA256: fmt.Sprintf("%x", sha256.Sum256(canonical)), Definitions: len(defs), References: map[string]int{}}
	var visit func(any)
	visit = func(node any) {
		switch v := node.(type) {
		case []any:
			for _, child := range v {
				visit(child)
			}
		case map[string]any:
			if namespace, ok := v["x-tag-reference"].(string); ok {
				index.References[namespace]++
			}
			for _, child := range v {
				visit(child)
			}
		}
	}
	visit(schema)
	return index
}
