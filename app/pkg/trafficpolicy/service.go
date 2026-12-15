package trafficpolicy

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"xorm.io/xorm"
)

// Record is the single row that atomically stores metadata plus the write-ahead intent. Config bytes
// are not duplicated here: recovery compares canonical before/after hashes.
type Record struct {
	ID         int64  `xorm:"pk"`
	State      string `xorm:"TEXT"`
	Pending    string `xorm:"TEXT"`
	BeforeHash string
	AfterHash  string
}

func (Record) TableName() string { return "traffic_policy_state" }

type Service struct {
	db       *xorm.Engine
	manager  *config.Manager
	applying bool
}

func New(db *xorm.Engine, m *config.Manager) (*Service, error) {
	if err := db.Sync2(new(Record)); err != nil {
		return nil, err
	}
	s := &Service{db: db, manager: m}
	m.SetWriteBarrier(func(raw []byte) error {
		if s.applying {
			return nil
		}
		return s.recover(raw)
	})
	m.SetSectionGuard(s.guardRules)
	// Reconcile pending operations at startup, including interrupted finalization.
	if raw, err := os.ReadFile(m.GetConfigPath()); err == nil {
		if err = s.recover(raw); err != nil && !errors.Is(err, ErrRecovery) {
			return nil, err
		}
	}
	return s, nil
}

func (s *Service) record() (Record, error) {
	r := Record{ID: 1}
	ok, err := s.db.ID(1).Get(&r)
	if err != nil {
		return r, err
	}
	if !ok {
		r.State = string(encoded(State{Groups: []Group{}, Policies: []Policy{}}))
		_, err = s.db.Insert(&r)
	}
	return r, err
}

func (s *Service) write(r Record) error {
	_, err := s.db.ID(1).AllCols().Update(&r)
	return err
}

// recover reconciles the write-ahead intent with the current config hash.
func (s *Service) recover(raw []byte) error {
	r, err := s.record()
	if err != nil {
		return err
	}
	if r.Pending == "" {
		return nil
	}
	d, err := decode(raw)
	if err != nil {
		return err
	}
	h := hash(d)
	switch h {
	case r.AfterHash:
		r.State = r.Pending
	case r.BeforeHash:
	default:
		return ErrRecovery
	}
	r.Pending = ""
	r.BeforeHash = ""
	r.AfterHash = ""
	return s.write(r)
}

func (s *Service) load(raw []byte) (State, error) {
	if err := s.recover(raw); err != nil {
		return State{}, err
	}
	r, err := s.record()
	if err != nil {
		return State{}, err
	}
	var state State
	err = json.Unmarshal([]byte(r.State), &state)
	return state, err
}

func revision(d Rule, state State) string { return hash([]any{d, state}) }

// Snapshot reports policy ownership against the latest configuration.
func (s *Service) Snapshot(ctx context.Context) (Snapshot, error) {
	var out Snapshot
	err := s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, _ func(config.ConfigDocument) error) error {
		state, err := s.load(doc.Raw)
		recovery := errors.Is(err, ErrRecovery)
		if recovery {
			r, readErr := s.record()
			if readErr != nil {
				return readErr
			}
			err = json.Unmarshal([]byte(r.State), &state)
		}
		if err != nil {
			return err
		}
		d, err := decode(doc.Raw)
		if err != nil {
			return err
		}
		resolvers := dnsResolvers(section(d, "dns"))
		out = Snapshot{
			ConfigRevision: config.Fingerprint(doc.Raw),
			DNSDefault:     resolvers.defaultResolver,
			DNSPaths:       resolvers.paths,
			DNSRcodes:      resolvers.rcodes,
			Recovery:       recovery,
			State:          cloneState(state),
			Revision:       revision(d, state),
			Servers:        resolvers.servers,
			Outbounds:      tags(d["outbounds"]),
			RuleSets:       tags(section(d, "route")["rule_set"]),
			RouteRules:     rules(d, "route"),
			DNSRules:       rules(d, "dns"),
		}
		out.SetKinds = contentKinds(d)
		for _, tag := range out.RuleSets {
			if kind := out.SetKinds[tag]; kind == "ip" || kind == "ip-source" {
				out.IPOnlySets = append(out.IPOnlySets, tag)
			}
		}
		for i := range out.Policies {
			out.Policies[i].Status = reportedStatus(out.Policies[i], state, d, out.Servers)
			if out.Policies[i].Status == "synced" && hasLegacyIPMatch(out.Policies[i], out.SetKinds) {
				out.DNSRepairs = append(out.DNSRepairs, out.Policies[i].Name)
			}
			if out.Policies[i].Status == "modified" {
				_, _, err := acceptSettings(out.Policies[i], state, d)
				out.Policies[i].CanAdopt = err == nil
			}
		}
		return nil
	})
	return out, err
}

var (
	ErrRevisionChanged  = errors.New("configuration or dependencies changed; refresh and preview again")
	ErrCandidateChanged = errors.New("proposed rules changed; preview again before saving")
	ErrRuleSetChanged   = errors.New("rule set changed; refresh and preview again")
	ErrUnsupportedCore  = errors.New("installed core does not support parallel DNS evaluation")
)

// Plan previews a command against the current managed policy revision.
func (s *Service) Plan(ctx context.Context, c Command) (Plan, error) {
	var p Plan
	err := s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, _ func(config.ConfigDocument) error) error {
		if isRecovery(c) {
			var err error
			p, err = s.recoveryPlan(doc.Raw, c)
			return err
		}
		state, err := s.load(doc.Raw)
		if err != nil {
			return err
		}
		if c.Revision != "" {
			current, err := decode(doc.Raw)
			if err != nil {
				return err
			}
			if revision(current, state) != c.Revision {
				return ErrRevisionChanged
			}
		}
		p, err = build(doc.Raw, state, c)
		return err
	})
	if err == nil {
		next, decodeErr := decode(p.document)
		if decodeErr != nil {
			return Plan{}, decodeErr
		}
		p.ResultRevision = revision(next, p.state)
	}
	return p, err
}

// Commit saves the previewed change and journals metadata so an interrupted
// write can be reconciled when the service opens the configuration again.
func (s *Service) Commit(ctx context.Context, c Command) error {
	_, err := s.CommitWithReceipt(ctx, c)
	return err
}

// CommitWithReceipt reports only this operation's effect, independently of older pending edits.
func (s *Service) CommitWithReceipt(ctx context.Context, c Command) (CommitReceipt, error) {
	if isRecovery(c) {
		err := s.commitRecovery(ctx, c)
		return CommitReceipt{Saved: err == nil}, err
	}
	changed := false
	err := s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, save func(config.ConfigDocument) error) error {
		state, err := s.load(doc.Raw)
		if err != nil {
			return err
		}
		d, err := decode(doc.Raw)
		if err != nil {
			return err
		}
		if c.Revision == "" || c.Revision != revision(d, state) {
			return ErrRevisionChanged
		}
		p, err := build(doc.Raw, state, c)
		if err != nil {
			return err
		}
		if c.CandidateHash == "" || c.CandidateHash != p.Command.CandidateHash {
			return ErrCandidateChanged
		}
		next, _ := decode(p.document)
		changed = p.ConfigChanged
		if !changed {
			r, err := s.record()
			if err != nil {
				return err
			}
			r.State = string(encoded(p.state))
			return s.write(r)
		}
		// Both actions are checked by the installed core during save. The explicit
		// gate prevents silently emitting features absent from older core versions.
		caps, err := s.manager.CoreCapabilities(ctx)
		if err != nil {
			return err
		}
		if len(rules(next, "dns")) > 0 && addsDNS(p) && (!caps.DNSEvaluate || !caps.DNSRespond || !caps.DNSRace || !caps.DNSMatchResponse) {
			return ErrUnsupportedCore
		}
		r, err := s.record()
		if err != nil {
			return err
		}
		r.Pending = string(encoded(p.state))
		r.BeforeHash = hash(d)
		r.AfterHash = hash(next)
		if err = s.write(r); err != nil {
			return err
		}
		s.applying = true
		err = save(config.ConfigDocument{Raw: p.document})
		s.applying = false
		if err != nil { // Recover against what actually reached disk; never guess.
			raw, readErr := os.ReadFile(s.manager.GetConfigPath())
			if readErr == nil {
				if recoveryErr := s.recover(raw); recoveryErr != nil {
					return fmt.Errorf("%w; recovery pending: %v", err, recoveryErr)
				}
			}
			return err
		}
		if err = s.recover(p.document); err != nil {
			return fmt.Errorf("%w: configuration saved; metadata finalization pending: %w", ErrRecovery, err)
		}
		return nil
	})
	if err != nil {
		return CommitReceipt{}, err
	}
	return CommitReceipt{Saved: true, ConfigChanged: changed, RestartRequired: changed}, nil
}

func addsDNS(p Plan) bool {
	if hash(p.Before["dns"]) == hash(p.After["dns"]) {
		return false
	}
	switch p.Command.Action {
	case "normalize_dns", "repair_policy", "save_policy", "save_group", "delete_group", "restore_policy", "accept_policy":
		return true
	default:
		return false
	}
}

// MetadataRevision is called inside the document mutation lock, after recovery.
func (s *Service) MetadataRevision() (string, error) {
	r, err := s.record()
	if err != nil {
		return "", err
	}
	return hash(r.State), nil
}
