package changes

import (
	"context"
	"errors"
	"reflect"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

type Runtime interface {
	MatchesProcess(int) bool
	Info() (singbox.ServiceInfo, error)
	WithLifecycle(func(restart, stop func() error) error) error
}
type observation struct {
	PID      int
	Started  int64
	Version  string
	Selected map[string]string
}

func (s *Service) observe(parent context.Context, groups []string) (observation, error) {
	var result observation
	info, err := s.runtime.Info()
	if err != nil {
		return result, errRuntime
	}
	if !info.Running {
		return result, nil
	}
	if info.PID <= 0 {
		return result, errRuntime
	}
	result.PID = info.PID
	result.Started = info.StartedAtUnix
	clash, err := s.manager.GetClashAPISettings()
	if err != nil {
		return result, errRuntime
	}
	if clash.ExternalController == "" && len(groups) == 0 {
		return result, nil
	}
	client, err := clashapi.NewFromValues(clash.ExternalController, clash.Secret)
	if err != nil {
		return result, errRuntime
	}
	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	result.Version = client.RunningVersion(ctx)
	if result.Version == "" {
		return result, errRuntime
	}
	if len(groups) == 0 {
		return result, nil
	}
	proxies, err := client.Proxies(ctx)
	if err != nil {
		return result, errRuntime
	}
	result.Selected = map[string]string{}
	for _, group := range groups {
		for _, proxy := range proxies {
			if proxy.Name == group && proxy.Now != "" {
				result.Selected[group] = proxy.Now
				break
			}
		}
		if result.Selected[group] == "" {
			return result, errRuntime
		}
	}
	return result, nil
}

func (o observation) sameProcess(pid int, started int64) bool {
	return pid > 0 && pid == o.PID && started == o.Started
}

// Require a stable, fresh process and, when configured, controller identity
// and selector observations. This is a startup check, not proof of traffic.
func (s *Service) healthy(parent context.Context, j journal) (observation, bool) {
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	// Some init systems return as soon as the process is spawned.
	var first observation
	for {
		live, err := s.observe(ctx, j.Groups)
		// A controller may still be starting. Bind recovery to the first
		// process seen, even if that controller never becomes reachable.
		if live.PID != 0 && !j.Before.sameProcess(live.PID, live.Started) {
			if first.PID != 0 && !first.sameProcess(live.PID, live.Started) {
				return first, false
			}
			first = live
			if err == nil {
				break
			}
		}
		select {
		case <-ctx.Done():
			return first, false
		case <-time.After(250 * time.Millisecond):
		}
	}
	if !s.runtime.MatchesProcess(first.PID) || first.Version != "" && first.Version != j.Version {
		return first, false
	}
	if j.Before.Selected != nil && !reflect.DeepEqual(first.Selected, j.Before.Selected) {
		return first, false
	}
	select {
	case <-ctx.Done():
		return first, false
	case <-time.After(1200 * time.Millisecond):
	}
	next, err := s.observe(ctx, j.Groups)
	return first, err == nil && reflect.DeepEqual(next, first) && s.runtime.MatchesProcess(next.PID)
}

func (s *Service) Activate(ctx context.Context, owner int64, id string) (Status, error) {
	var j journal
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		return s.runtime.WithLifecycle(func(restart, stop func() error) error {
			var err error
			j, err = s.read(tx.Document.Raw)
			if err != nil {
				return err
			}
			if j.Owner != owner || j.ID != id || j.State != "pending" {
				return errStale
			}
			if err = s.check(ctx, tx, j, j.Candidate); err != nil {
				return err
			}
			backup, err := s.manager.GetVersionDocument(j.Backup)
			if err != nil || digest(backup.Raw) != j.Revision {
				return errBackup
			}
			if _, err = tx.Check(ctx, backup.Raw); err != nil {
				return errors.New("unsafe_backup")
			}
			if _, err = tx.Check(ctx, tx.Document.Raw); err != nil {
				return errValidation
			}
			if err = s.check(ctx, tx, j, j.Candidate); err != nil {
				return err
			}
			if j.Before.PID > 0 && !s.runtime.MatchesProcess(j.Before.PID) {
				return errRuntime
			}
			if j.Before.PID == 0 && len(j.Groups) > 0 {
				clash, err := s.manager.GetClashAPISettings()
				if err != nil || clash.ExternalController == "" {
					return errRuntime
				}
			}
			j.State = "starting"
			if err = s.persist(j); err != nil {
				return errJournal
			}
			// A client disconnect during restart must not cancel recovery.
			recovery, cancel := context.WithTimeout(context.Background(), 45*time.Second)
			defer cancel()
			j.Failure = "restart_failed"
			var attempted observation
			if restart() == nil {
				j.Failure = "health_failed"
				live, ok := s.healthy(recovery, j.forCandidate())
				attempted = live
				if ok && tx.Unchanged(recovery, j.Binary) {
					s.recordLaunch(live, j.Candidate)
					j.State = "verified"
					j.Failure = ""
					j.PID = live.PID
					j.Started = live.Started
					j.CheckedController = live.Version != ""
					if s.persist(j) != nil {
						return errJournal
					}
					return nil
				}
			}
			j.State = "recovering"
			if s.persist(j) != nil {
				return errJournal
			}
			j.State = "failed"
			live, probeErr := s.runtime.Info()
			// A failed restart does not confer ownership of any new PID.
			// Never replace the file or stop a service started by someone else.
			expected := attempted
			if expected.PID == 0 {
				expected = j.Before
			}
			safe := probeErr == nil && (!live.Running || (expected.sameProcess(live.PID, live.StartedAtUnix) && s.runtime.MatchesProcess(live.PID)))
			meta, err := s.metadata(j.Mode)
			if safe && err == nil && meta == j.Metadata && tx.Unchanged(recovery, j.Binary) && tx.Replace(recovery, backup.Raw, j.Binary) == nil {
				// Validation and replacement can take time. A supervisor may
				// have claimed the service while the backup was checked.
				now, readErr := s.runtime.Info()
				if readErr != nil || now.Running && (!expected.sameProcess(now.PID, now.StartedAtUnix) || !s.runtime.MatchesProcess(now.PID)) {
					if err := s.persist(j); err != nil {
						return errJournal
					}
					return nil
				}
				if j.Before.PID == 0 {
					if !now.Running {
						j.State = "rolled_back"
						if err := s.persist(j); err != nil {
							return errJournal
						}
						return nil
					}
					info, stopErr := singbox.ServiceInfo{}, stop()
					if stopErr == nil {
						info, stopErr = s.runtime.Info()
					}
					if stopErr == nil && !info.Running {
						j.State = "rolled_back"
					}
				} else if restart() == nil {
					if live, ok := s.healthy(recovery, j); ok && tx.Unchanged(recovery, j.Binary) {
						s.recordLaunch(live, j.Revision)
						j.State = "rolled_back"
						j.PID = live.PID
						j.Started = live.Started
					}
				}
			}
			if s.persist(j) != nil {
				return errJournal
			}
			return nil
		})
	})
	return j.Status, err
}

// Some service managers acknowledge a restart before a PID is available.
// Complete the launch evidence only after both health observations agree.
func (s *Service) recordLaunch(live observation, revision string) {
	if live.PID <= 0 || live.Started <= 0 {
		return
	}
	previous := s.manager.RevisionHistory().Launch
	if previous != nil && previous.PID == live.PID && previous.Started == live.Started && previous.Revision == revision {
		return
	}
	s.manager.RecordRevision(config.RevisionEvent{Kind: "restart", PID: live.PID, Started: live.Started, Revision: revision})
}
