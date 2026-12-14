package config

import (
	"bytes"
	"context"
	"errors"
	"os"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

// ChangeTx is valid only inside WithChange. The same lock also serializes
// subscription refreshes, section edits, raw saves and policy commits.
type ChangeTx struct {
	manager  *Manager
	Document ConfigDocument
	backup   int64
}

func (m *Manager) WithChange(ctx context.Context, run func(*ChangeTx) error) error {
	return m.WithDocumentLock(ctx, func(doc ConfigDocument, _ func(ConfigDocument) error) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if m.writeBarrier != nil {
			if err := m.writeBarrier(doc.Raw); err != nil {
				return err
			}
		}
		return run(&ChangeTx{manager: m, Document: doc})
	})
}

func (tx *ChangeTx) Build(ctx context.Context) core.Build { return core.Inspect(ctx, tx.manager.core) }

func (tx *ChangeTx) Check(ctx context.Context, raw []byte) (int, error) {
	if _, err := NewConfigDocument(raw); err != nil {
		return 0, err
	}
	if len(CheckReferences(raw)) != 0 {
		return 0, errors.New("invalid_references")
	}
	path := tx.manager.newConfigPath
	if err := os.WriteFile(path, raw, 0600); err != nil {
		return 0, err
	}
	defer os.Remove(path)
	return core.CheckWarnings(ctx, tx.manager.core, path)
}

func (tx *ChangeTx) Backup() (int64, error) {
	store := tx.manager.store
	if store == nil {
		return 0, errors.New("history unavailable")
	}
	id, err := store.Save(tx.Document.Raw)
	if err != nil {
		return 0, err
	}
	saved, err := store.Get(id)
	if err != nil || id <= 0 || !bytes.Equal(tx.Document.Raw, saved) {
		return 0, errors.New("history verification failed")
	}
	tx.backup = id
	return id, nil
}

func (tx *ChangeTx) Unchanged(ctx context.Context, binary string) bool {
	current, err := os.ReadFile(tx.manager.configPath)
	return err == nil && bytes.Equal(current, tx.Document.Raw) && binary != "" && tx.Build(ctx).SHA256 == binary
}

// Replace skips the normal best-effort snapshot. The caller has already
// verified the backup and journal. Recheck immediately before atomic rename.
func (tx *ChangeTx) Replace(ctx context.Context, raw []byte, binary string) error {
	if guard := tx.manager.sectionGuard; guard != nil {
		if err := guard(tx.Document.Raw, raw); err != nil {
			return err
		}
	}
	doc := ConfigDocument{Raw: raw}
	kind := "save"
	if tx.backup == 0 {
		kind = "rollback"
	}
	err := tx.manager.saveWithGuard(ctx, doc, func() error {
		if !tx.Unchanged(ctx, binary) {
			return errors.New("changed during validation")
		}
		return ctx.Err()
	}, tx.backup, kind)
	if err == nil {
		tx.Document = doc
	}
	return err
}
