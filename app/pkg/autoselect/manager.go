package autoselect

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"strings"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/nodehistory"
	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

const key = "proxy_auto_selection"

// Policy controls recurring quality checks for one Selector.
type Policy struct {
	Enabled         bool `json:"enabled"`
	IntervalSeconds int  `json:"interval_seconds"`
}

// Status is the latest evaluation and switch history exposed to callers.
type Status struct {
	Policy
	Reason           string    `json:"reason"`
	LastChecked      time.Time `json:"last_checked,omitempty"`
	NextCheck        time.Time `json:"next_check,omitempty"`
	LastSwitched     time.Time `json:"last_switched,omitempty"`
	Selected         string    `json:"selected,omitempty"`
	Previous         string    `json:"previous,omitempty"`
	LastSwitchTo     string    `json:"last_switch_to,omitempty"`
	LastSwitchReason string    `json:"last_switch_reason,omitempty"`
	Error            string    `json:"error,omitempty"`
}

// Settings stores policies and provides the thresholds used for evaluation.
type Settings interface {
	Get(string) (string, error)
	Set(string, string) error
	GetNodeQuality() settings.NodeQuality
	GetProbeInterval() time.Duration
}

// Runtime exposes the Clash operations needed for a running Selector.
type Runtime interface {
	Proxies(context.Context) ([]clashapi.Proxy, error)
	SelectProxy(context.Context, string, string) error
	Delay(context.Context, string, string, time.Duration) (int, error)
}

// History provides recent observations for the requested members.
type History interface {
	Recent([]string, int) (map[string][]nodehistory.Point, error)
}

// Manager coordinates stored policies, runtime selection and background checks.
type Manager struct {
	// mu serializes policy changes with checks, including the live switch.
	mu sync.Mutex
	// Status readers can proceed while a check waits for the runtime.
	statusMu sync.Mutex
	// lifecycleMu protects starting and joining the scheduler.
	lifecycleMu sync.Mutex
	settings    Settings
	history     History
	connect     func() (Runtime, error)
	policies    map[string]Policy
	states      map[string]Status
	cancel      context.CancelFunc
	done        chan struct{}
	pending     map[string]string
}

// New constructs a manager without reading storage or starting checks.
func New(settingsStore Settings, history History, connect func() (Runtime, error)) *Manager {
	return &Manager{
		settings: settingsStore,
		history:  history,
		connect:  connect,
		policies: map[string]Policy{},
		states:   map[string]Status{},
		pending:  map[string]string{},
	}
}

// Init loads persisted policies before the scheduler starts.
func (m *Manager) Init() error {
	raw, err := m.settings.Get(key)
	if errors.Is(err, settings.ErrSettingNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if err = json.Unmarshal([]byte(raw), &m.policies); err != nil {
		return err
	}
	if m.policies == nil {
		m.policies = map[string]Policy{}
	}
	for group, p := range m.policies {
		if err = validate(p); err != nil {
			return err
		}
		m.setStatus(group, initialStatus(p))
	}
	return nil
}

func validate(p Policy) error {
	if p.IntervalSeconds < 60 || p.IntervalSeconds > 86400 {
		return fault.New(fault.Input, "interval_seconds must be between 60 and 86400")
	}
	return nil
}

func (m *Manager) persist(policies map[string]Policy) error {
	raw, err := json.Marshal(policies)
	if err == nil {
		err = m.settings.Set(key, string(raw))
	}
	return err
}

// Configure serializes policy changes against evaluations and persists before
// activation. Disabling a policy does not require a running sing-box.
func (m *Manager) Configure(ctx context.Context, group string, p Policy) (Status, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	group = strings.TrimSpace(group)
	if group == "" {
		return Status{}, fault.New(fault.Input, "group is required")
	}
	if err := validate(p); err != nil {
		return Status{}, err
	}
	if p.Enabled {
		runtime, err := m.connect()
		if err != nil {
			return Status{}, err
		}
		list, err := runtime.Proxies(ctx)
		if err != nil {
			return Status{}, err
		}
		if findSelector(list, group) == nil {
			return Status{}, fault.New(fault.Input, "quality auto-selection requires a running Selector group")
		}
	}
	if err := m.savePolicy(group, p); err != nil {
		return Status{}, err
	}
	state := initialStatus(p)
	previous := m.state(group)
	state.LastSwitched = previous.LastSwitched
	state.Selected = previous.Selected
	state.Previous = previous.Previous
	state.LastSwitchReason = previous.LastSwitchReason
	state.LastSwitchTo = previous.LastSwitchTo
	m.setStatus(group, state)
	return state, nil
}

func initialStatus(p Policy) Status {
	s := Status{Policy: p, Reason: "disabled"}
	if p.Enabled {
		s.Reason = "waiting"
	}
	return s
}

func (m *Manager) setStatus(group string, s Status) {
	m.statusMu.Lock()
	defer m.statusMu.Unlock()
	m.states[group] = s
}

func (m *Manager) state(group string) Status {
	m.statusMu.Lock()
	defer m.statusMu.Unlock()
	return m.states[group]
}

// Statuses returns a snapshot that callers can read or modify independently.
func (m *Manager) Statuses() map[string]Status {
	m.statusMu.Lock()
	defer m.statusMu.Unlock()
	result := make(map[string]Status, len(m.states))
	maps.Copy(result, m.states)
	return result
}

// savePolicy requires mu. Publish the change only after persistence succeeds.
func (m *Manager) savePolicy(group string, policy Policy) error {
	next := make(map[string]Policy, len(m.policies)+1)
	maps.Copy(next, m.policies)
	next[group] = policy
	if err := m.persist(next); err != nil {
		return err
	}
	m.policies = next
	return nil
}

// Pause completes before a manual selection, preventing a concurrent scheduler
// tick from undoing the user's explicit choice.
func (m *Manager) Pause(group string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	p, ok := m.policies[group]
	if !ok || !p.Enabled {
		return nil
	}
	p.Enabled = false
	if err := m.savePolicy(group, p); err != nil {
		return err
	}
	m.setStatus(group, Status{Policy: p, Reason: "disabled"})
	return nil
}
