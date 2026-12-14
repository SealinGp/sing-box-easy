package changes

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"reflect"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/compatibility"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

var (
	errStale      = errors.New("stale")
	errJournal    = errors.New("journal_failed")
	errBackup     = errors.New("backup_failed")
	errValidation = errors.New("validation_failed")
	errRuntime    = errors.New("runtime_changed")
)

type metadata interface{ MetadataRevision() (string, error) }
type Service struct {
	manager  *config.Manager
	runtime  Runtime
	policies metadata
	path     string
	now      func() time.Time
	plans    map[string]plan // accessed only inside the document lock
}
type plan struct {
	preview          Preview
	request          Request
	owner            int64
	binary, metadata string
	before           observation
}

func New(m *config.Manager, r Runtime, policies metadata) *Service {
	return &Service{manager: m, runtime: r, policies: policies, path: m.GetConfigPath() + ".download-change", now: time.Now, plans: map[string]plan{}}
}

func (s *Service) Options() (Options, error) {
	doc, err := s.manager.GetConfigDocument()
	if err != nil {
		return Options{}, errors.New("invalid_document")
	}
	g, err := index(doc.Raw)
	if err != nil {
		return Options{}, err
	}
	return g.options, nil
}

func (s *Service) metadata() (string, error) {
	if s.policies == nil {
		return "", nil
	}
	revision, err := s.policies.MetadataRevision()
	if err != nil {
		return "", errStale
	}
	return revision, nil
}

func (s *Service) Preview(ctx context.Context, owner int64, req Request) (Preview, error) {
	var p Preview
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		b := tx.Build(ctx)
		if !compatibility.CanEditDownloads(b) {
			return errors.New("unsupported")
		}
		draft, candidate, err := build(tx.Document.Raw, req)
		if err != nil {
			return err
		}
		p = draft
		p.Version = b.Version
		if p.Candidate == p.Revision {
			return nil
		}
		meta, err := s.metadata()
		if err != nil {
			return err
		}
		p.Warnings, err = tx.Check(ctx, candidate)
		if err != nil {
			return errValidation
		}
		before, err := s.observe(ctx, p.Groups)
		if err != nil {
			return err
		}
		if before.Version != "" && before.Version != b.Version {
			return errRuntime
		}
		p.Selected = before.Selected
		now := s.now()
		for id, old := range s.plans {
			if old.preview.Expires <= now.Unix() {
				delete(s.plans, id)
			}
		}
		if len(s.plans) >= 64 {
			return errors.New("too_many_plans")
		}
		var nonce [24]byte
		if _, err := rand.Read(nonce[:]); err != nil {
			return errJournal
		}
		p.ID = hex.EncodeToString(nonce[:])
		p.Expires = now.Add(10 * time.Minute).Unix()
		s.plans[p.ID] = plan{p, req, owner, b.SHA256, meta, before}
		return nil
	})
	return p, err
}

func (s *Service) check(ctx context.Context, tx *config.ChangeTx, j journal, revision string) error {
	meta, err := s.metadata()
	if err != nil || meta != j.Metadata || digest(tx.Document.Raw) != revision || !tx.Unchanged(ctx, j.Binary) {
		return errStale
	}
	live, err := s.observe(ctx, j.Groups)
	if err != nil || !reflect.DeepEqual(live, j.Before) {
		return errRuntime
	}
	return nil
}

func (s *Service) Commit(ctx context.Context, owner int64, id string, acceptDefault bool) (Status, error) {
	var j journal
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		saved, ok := s.plans[id]
		if !ok || saved.owner != owner || saved.preview.Expires <= s.now().Unix() {
			return errStale
		}
		p := saved.preview
		if p.NewDefault && !acceptDefault {
			return errors.New("confirm_default")
		}
		if _, err := s.read(tx.Document.Raw); err != nil {
			return err
		}
		j = journal{Status: Status{ID: id, State: "preparing", Revision: p.Revision, Candidate: p.Candidate},
			Version: p.Version, Owner: owner, Binary: saved.binary, Metadata: saved.metadata, Before: saved.before, Groups: p.Groups}
		if err := s.check(ctx, tx, j, j.Revision); err != nil {
			return err
		}
		rebuilt, raw, err := build(tx.Document.Raw, saved.request)
		if err != nil || rebuilt.Candidate != p.Candidate {
			return errStale
		}
		if _, err = tx.Check(ctx, raw); err != nil {
			return errValidation
		}
		if err := s.check(ctx, tx, j, j.Revision); err != nil {
			return err
		}
		j.Backup, err = tx.Backup()
		if err != nil {
			return errBackup
		}
		if err = s.persist(j); err != nil {
			return errJournal
		}
		delete(s.plans, id)
		if err = tx.Replace(ctx, raw, j.Binary); err != nil {
			return errors.New("save_failed")
		}
		j.State = "pending"
		if err = s.persist(j); err != nil {
			return errJournal
		}
		return nil
	})
	return j.Status, err
}

func (s *Service) Current(ctx context.Context, owner int64) (Status, error) {
	var status Status
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		j, err := s.read(tx.Document.Raw)
		if err != nil {
			return err
		}
		if j.ID != "" && j.Owner == owner {
			status = j.Status
			if status.State == "pending" && s.check(ctx, tx, j, j.Candidate) != nil {
				status.State = "stale"
			}
			if status.State == "verified" {
				info, err := s.runtime.Info()
				if err != nil || !info.Running || info.PID != status.PID || info.StartedAtUnix != j.Started || !s.runtime.MatchesProcess(info.PID) || tx.Build(ctx).SHA256 != j.Binary {
					status.State = "stale"
				}
			}
		}
		return nil
	})
	return status, err
}
