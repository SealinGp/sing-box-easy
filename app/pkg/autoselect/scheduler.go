package autoselect

import (
	"context"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"go.uber.org/zap"
)

// Start launches one scheduler. A group's policy controls when it is due.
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
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				m.Tick(ctx, time.Now())
			}
		}
	}()
}

// Close cancels the scheduler and waits for its active check to finish.
func (m *Manager) Close() {
	m.lifecycleMu.Lock()
	defer m.lifecycleMu.Unlock()

	if m.cancel != nil {
		m.cancel()
		<-m.done
		m.cancel = nil
	}
}

// Tick evaluates due groups while serializing against manual selection.
func (m *Manager) Tick(ctx context.Context, now time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()

	for group, p := range m.policies {
		if ctx.Err() != nil {
			return
		}
		state := m.state(group)
		if !p.Enabled || now.Before(state.NextCheck) {
			continue
		}

		state.Policy = p
		state.LastChecked = now
		state.NextCheck = now.Add(time.Duration(p.IntervalSeconds) * time.Second)
		state.Error = ""
		runCtx, cancel := context.WithTimeout(ctx, 60*time.Second)
		selected, reason, err := m.evaluate(runCtx, group, now)
		cancel()
		state.Reason = reason
		if err != nil {
			state.Reason = "error"
			state.Error = err.Error()
		}
		if err == nil && selected != "" {
			state.Selected = selected
		}
		if err == nil && isSwitch(reason) {
			state.Previous = m.state(group).Previous
			state.LastSwitchReason = reason
			state.LastSwitchTo = selected
			state.LastSwitched = now
			logger.Info("Quality auto-selection switched node", zap.String("group", group), zap.String("node", selected))
		}
		m.setStatus(group, state)
	}
}
