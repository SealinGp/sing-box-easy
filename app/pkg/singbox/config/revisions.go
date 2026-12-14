package config

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

// Events contain only fingerprints, known field paths and process identity.
// Never persist connection destinations or raw configuration in this file.
type RevisionEvent struct {
	At       int64    `json:"at"`
	Kind     string   `json:"kind"`
	Revision string   `json:"revision,omitempty"`
	Previous string   `json:"previous,omitempty"`
	Backup   int64    `json:"backup,omitempty"`
	Sections []string `json:"sections,omitempty"`
	Paths    []string `json:"paths,omitempty"`
	More     bool     `json:"more,omitempty"`
	PID      int      `json:"pid,omitempty"`
	Started  int64    `json:"started,omitempty"`
}

type RevisionHistory struct {
	Launch *RevisionEvent  `json:"launch,omitempty"`
	Events []RevisionEvent `json:"events"`
}

func Fingerprint(data []byte) string {
	if len(data) == 0 {
		return ""
	}
	return fmt.Sprintf("%x", sha256.Sum256(data))
}

func (m *Manager) readHistory() RevisionHistory {
	if m.historyLost {
		return RevisionHistory{}
	}
	var h RevisionHistory
	data, err := os.ReadFile(m.configPath + ".revisions")
	if err != nil || len(data) > 128<<10 || json.Unmarshal(data, &h) != nil {
		return RevisionHistory{}
	}
	return h
}

func (m *Manager) RevisionHistory() RevisionHistory {
	m.revisionMu.Lock()
	defer m.revisionMu.Unlock()
	return m.readHistory()
}

// Recording is independent of mutationMu. Restart can run inside a guarded
// config transaction. Never acquire that lock from a lifecycle callback.
func (m *Manager) RecordRevision(event RevisionEvent) {
	m.revisionMu.Lock()
	defer m.revisionMu.Unlock()
	h := m.readHistory()
	event.At = time.Now().UnixMilli()
	if event.Kind != "save" && event.Kind != "rollback" {
		h.Launch = nil
		if event.PID > 0 && event.Started > 0 && event.Revision != "" {
			h.Launch = &event
		}
	}
	h.Events = append(h.Events, event)
	if len(h.Events) > 64 {
		h.Events = h.Events[len(h.Events)-64:]
	}
	if err := m.persistHistory(h); err != nil {
		// An evidence write cannot undo a successful service operation.
		// Invalidate prior evidence, especially after an in-place reload.
		m.historyLost = true
	} else {
		m.historyLost = false
	}
}

func (m *Manager) persistHistory(h RevisionHistory) error {
	f, err := os.CreateTemp(filepath.Dir(m.configPath), ".revisions-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(h)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), m.configPath+".revisions")
}

func (m *Manager) recordSave(before, after []byte, backup int64, kind string) {
	event := RevisionEvent{Kind: kind, Revision: Fingerprint(after), Previous: Fingerprint(before), Backup: backup}
	if event.Revision == event.Previous {
		return
	}
	a, _ := dependency.Decode(before)
	b, _ := dependency.Decode(after)
	for _, field := range []string{"dns", "route", "inbounds", "outbounds", "http_clients", "endpoints", "experimental", "services", "log", "certificate", "certificate_providers", "network_namespaces", "ntp"} {
		if !reflect.DeepEqual(a[field], b[field]) {
			event.Sections = append(event.Sections, field)
			event.changedFields(field, a[field], b[field])
		}
	}
	m.RecordRevision(event)
}

// Save a bounded, value-free diff for the actual change. A later history
// comparison against the current editor may include intervening changes.
// Only allowlisted field names and numeric positions can reach the journal.
func (e *RevisionEvent) changedFields(path string, before, after any) {
	if reflect.DeepEqual(before, after) {
		return
	}
	if len(e.Paths) >= 12 || len(path) > 96 {
		e.More = true
		return
	}
	a, wasList := before.([]any)
	b, isList := after.([]any)
	if wasList || isList {
		for i := 0; i < max(len(a), len(b)) && !e.More; i++ {
			var old, next any
			if i < len(a) {
				old = a[i]
			}
			if i < len(b) {
				next = b[i]
			}
			e.changedFields(fmt.Sprintf("%s[%d]", path, i), old, next)
		}
		return
	}
	previous, _ := before.(map[string]any)
	current, _ := after.(map[string]any)
	n := len(e.Paths)
	if previous != nil && current != nil {
		for _, field := range []string{"tag", "type", "server", "action", "final", "rules", "servers", "rule_set", "inbound", "outbound", "outbounds", "default", "domain_resolver", "default_domain_resolver", "detour", "http_client", "default_http_client", "download_detour", "match_response", "route_address_set", "route_exclude_address_set"} {
			if !reflect.DeepEqual(previous[field], current[field]) {
				e.changedFields(path+"."+field, previous[field], current[field])
				if e.More {
					return
				}
			}
		}
	}
	if n == len(e.Paths) {
		prefix := "~ "
		if before == nil {
			prefix = "+ "
		} else if after == nil {
			prefix = "- "
		}
		e.Paths = append(e.Paths, prefix+path)
	}
}
