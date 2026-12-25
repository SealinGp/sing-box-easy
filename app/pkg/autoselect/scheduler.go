package autoselect

import (
	"context"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"go.uber.org/zap"
)

const healthInterval = 30 * time.Second
const retryInterval = 10 * time.Second

type groupControl struct {
	sync.Mutex
	cursor   int // Owned by the single running check for this group.
	running  bool
	cancel   context.CancelFunc
	optimize time.Time
}

func (m *Manager) control(name string) *groupControl {
	v, _ := m.groups.LoadOrStore(name, &groupControl{})
	return v.(*groupControl)
}

func (g *groupControl) invalidate() {
	if g.cancel != nil {
		g.cancel()
		g.cancel = nil
	}
}

// Manual preserves emergency recovery while deferring performance changes.
func (m *Manager) Manual(name, node string, apply func() error) error {
	g := m.control(name)
	g.Lock()
	defer g.Unlock()
	if err := apply(); err != nil {
		return err
	}
	s := m.state(name)
	if !s.Enabled {
		return nil
	}
	g.invalidate()
	m.pending.Delete(name)
	now := time.Now()
	g.optimize = now.Add(time.Duration(s.IntervalSeconds) * time.Second)
	s.Selected = node
	s.NextCheck = now.Add(healthInterval)
	s.Reason = "manual_hold"
	s.Error = ""
	m.setStatus(name, s)
	logger.Info("Manual node selection", zap.String("group", name), zap.String("node", node), zap.Time("optimize_after", g.optimize))
	return nil
}

func (m *Manager) Start() {
	m.lifecycleMu.Lock()
	defer m.lifecycleMu.Unlock()
	if m.cancel != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.cancel = cancel
	m.done = make(chan struct{})
	go func() {
		defer close(m.done)
		var jobs sync.WaitGroup
		defer jobs.Wait()
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-ticker.C:
				m.dispatch(ctx, now, &jobs)
			}
		}
	}()
}
func (m *Manager) Close() {
	m.lifecycleMu.Lock()
	defer m.lifecycleMu.Unlock()
	if m.cancel != nil {
		m.cancel()
		<-m.done
		m.cancel = nil
	}
}

func (m *Manager) Tick(ctx context.Context, now time.Time) {
	var jobs sync.WaitGroup
	m.dispatch(ctx, now, &jobs)
	jobs.Wait()
}

func (m *Manager) dispatch(ctx context.Context, now time.Time, jobs *sync.WaitGroup) {
	for name, s := range m.Statuses() {
		if !s.Enabled || now.Before(s.NextCheck) || ctx.Err() != nil {
			continue
		}
		g := m.control(name)
		if !g.TryLock() {
			continue
		}
		s = m.state(name)
		if g.running || !s.Enabled || now.Before(s.NextCheck) {
			g.Unlock()
			continue
		}
		run, cancel := context.WithTimeout(ctx, 60*time.Second)
		g.running = true
		g.cancel = cancel
		optimize := !now.Before(g.optimize)
		g.Unlock()
		jobs.Add(1)
		go func() {
			defer jobs.Done()
			defer cancel()
			start := time.Now()
			selected, reason, err := m.evaluate(run, name, now, optimize)
			g.Lock()
			defer g.Unlock()
			g.running = false
			if g.cancel == nil || ctx.Err() != nil {
				m.pending.Delete(name)
				return
			}
			g.cancel = nil
			state := m.state(name)
			state.LastChecked = now
			state.NextCheck = now.Add(healthInterval)
			state.Error = ""
			if err != nil || reason == "group_missing" || reason == "no_healthy_candidate" {
				state.NextCheck = now.Add(time.Since(start) + retryInterval)
				m.pending.Delete(name)
				if err != nil {
					reason = "error"
					state.Error = err.Error()
				}
			} else {
				if optimize || isSwitch(reason) {
					g.optimize = now.Add(time.Duration(state.IntervalSeconds) * time.Second)
				}
				if selected != "" {
					state.Selected = selected
				}
				if isSwitch(reason) {
					state.LastSwitched = now
					state.LastSwitchReason = reason
					state.LastSwitchTo = selected
				}
			}
			if reason != "healthy" || state.Reason != "manual_hold" {
				state.Reason = reason
			}
			m.setStatus(name, state)
			logger.Info("Quality check",
				zap.String("group", name),
				zap.String("reason", reason),
				zap.String("node", selected),
				zap.Bool("optimization", optimize),
				zap.Duration("elapsed", time.Since(start)),
				zap.Time("next", state.NextCheck),
				zap.Error(err),
			)
		}()
	}
}
