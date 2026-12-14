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
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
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
	rules    outbounds.RulesProvider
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

func (s *Service) metadata(mode string) (string, error) {
	// Existing download migration journals contain the policy revision alone.
	var rules string
	if mode == "rename" {
		var err error
		rules, err = s.rulesRevision()
		if err != nil {
			return "", err
		}
	}
	if s.policies == nil {
		return rules, nil
	}
	revision, err := s.policies.MetadataRevision()
	if err != nil {
		return "", errStale
	}
	return revision + rules, nil
}

func (s *Service) Preview(ctx context.Context, owner int64, req Request) (Preview, error) {
	var p Preview
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		b := tx.Build(ctx)
		if !compatibility.CanEditDownloads(b) || (req.Mode == "migration" && !compatibility.CanMigrate(b, req.Source)) {
			return errors.New("unsupported")
		}
		draft, candidate, err := s.candidate(tx.Document.Raw, req)
		if err != nil {
			return err
		}
		p = draft
		p.Version = b.Version
		if p.Candidate == p.Revision {
			return nil
		}
		meta, err := s.metadata(p.Mode)
		if err != nil {
			return err
		}
		p.Warnings, err = tx.Check(ctx, candidate)
		if err != nil {
			return errValidation
		}
		if p.Mode == "migration" {
			// The old encoding can already be rejected by the installed core.
			// Keep the diff useful without issuing a token for an unsafe save.
			if _, err := tx.Check(ctx, tx.Document.Raw); err != nil {
				p.Manual = true
				return nil
			}
		}
		before, err := s.observe(ctx, p.Groups)
		if err != nil {
			return err
		}
		if before.Version != "" && before.Version != b.Version {
			return errRuntime
		}
		if p.Mode == "rename" && before.PID == 0 {
			// There is no live selection to carry across from a stopped core.
			p.Groups = nil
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
	meta, err := s.metadata(j.Mode)
	if err != nil || meta != j.Metadata || digest(tx.Document.Raw) != revision || !tx.Unchanged(ctx, j.Binary) {
		return errStale
	}
	live, err := s.observe(ctx, j.Groups)
	if err != nil || !reflect.DeepEqual(live, j.Before) {
		return errRuntime
	}
	return nil
}

// A normal service restart can supersede a pending activation without
// changing the file. Use the same decision for display and subsequent saves.
// Missing evidence is not permission to overwrite a recovery record.
func (s *Service) stillPending(ctx context.Context, tx *config.ChangeTx, j journal) (bool, error) {
	if j.Candidate != digest(tx.Document.Raw) {
		return false, nil
	}
	build := tx.Build(ctx)
	if build.SHA256 == "" {
		return false, errRuntime
	}
	if build.SHA256 != j.Binary {
		return false, nil
	}
	meta, err := s.metadata(j.Mode)
	if err != nil {
		return false, err
	}
	if meta != j.Metadata {
		return false, nil
	}
	// A group may have been renamed by the newly started configuration.
	// Check process identity first, before looking up old selectors.
	info, err := s.runtime.Info()
	if err != nil || info.Running && info.PID <= 0 {
		return false, errRuntime
	}
	if info.Running != (j.Before.PID != 0) || info.Running && (info.PID != j.Before.PID || info.StartedAtUnix != j.Before.Started) {
		return false, nil
	}
	live, err := s.observe(ctx, j.Groups)
	if err != nil {
		return false, err
	}
	return reflect.DeepEqual(live, j.Before), nil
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
		current, err := s.read(tx.Document.Raw)
		if err != nil {
			return err
		}
		// The new preview must still match the current runtime. Do not
		// displace an activatable change or lose its recovery reference.
		if current.State == "pending" {
			pending, err := s.stillPending(ctx, tx, current)
			if err != nil {
				return err
			}
			if pending {
				return errStale
			}
		}
		j = journal{Status: Status{Mode: p.Mode, ID: id, State: "preparing", Revision: p.Revision, Candidate: p.Candidate},
			Version: p.Version, Owner: owner, Binary: saved.binary, Metadata: saved.metadata, Before: saved.before, Groups: p.Groups}
		if p.Mode == "rename" && len(p.Groups) > 0 {
			j.From, j.To = p.Source, p.Name
		}
		if err := s.check(ctx, tx, j, j.Revision); err != nil {
			return err
		}
		rebuilt, raw, err := s.candidate(tx.Document.Raw, saved.request)
		if err != nil || rebuilt.Candidate != p.Candidate {
			return errStale
		}
		if _, err = tx.Check(ctx, raw); err != nil {
			return errValidation
		}
		if err := s.check(ctx, tx, j, j.Revision); err != nil {
			return err
		}
		if p.Mode == "migration" {
			if _, err = tx.Check(ctx, tx.Document.Raw); err != nil {
				return errors.New("unsafe_backup")
			}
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
			if status.State == "pending" {
				if pending, err := s.stillPending(ctx, tx, j); !pending || err != nil {
					status.State = "stale"
				}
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
