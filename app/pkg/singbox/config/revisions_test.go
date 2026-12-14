package config

import (
	"bytes"
	"os"
	"testing"
)

func TestHistorySurvivesRollbackAndPanelRestart(t *testing.T) {
	store := newFakeStore()
	m, path := newTestManager(t, store, 10)
	old := []byte(`{"outbounds":[{"tag":"private-tag"}]}`)
	candidate := []byte(`{"dns":{"final":"private-tag"}}`)
	if err := os.WriteFile(path, candidate, 0600); err != nil {
		t.Fatal(err)
	}
	id, _ := store.Save(old)
	m.RecordRevision(RevisionEvent{Kind: "restart", Revision: Fingerprint(candidate), PID: 42, Started: 42})
	if err := m.RollbackToVersion(id); err != nil {
		t.Fatal(err)
	}
	m = NewManager(path, "sing-box", "")
	h := m.RevisionHistory()
	if h.Launch == nil || h.Launch.Revision != Fingerprint(candidate) || len(h.Events) != 2 {
		t.Fatal(h)
	}
	e := h.Events[1]
	if e.Kind != "rollback" || e.Previous != Fingerprint(candidate) || e.Revision != Fingerprint(old) || e.Backup == 0 || len(e.Sections) != 2 || len(e.Paths) != 2 {
		t.Fatal(e)
	}
	data, err := os.ReadFile(path + ".revisions")
	if err != nil || bytes.Contains(data, []byte("private-tag")) {
		t.Fatal(err, string(data))
	}
	for range 65 {
		m.RecordRevision(RevisionEvent{Kind: "save", Revision: "new"})
	}
	if h = m.RevisionHistory(); len(h.Events) != 64 || h.Launch == nil {
		t.Fatal(h)
	}
	m.RecordRevision(RevisionEvent{Kind: "reload"})
	if m.RevisionHistory().Launch != nil {
		t.Fatal("reload is not a verified launch")
	}
}
