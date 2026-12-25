package autoselect

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/nodehistory"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

// evaluate reads the running group, makes a decision and rechecks the group
// immediately before applying a switch. Only the final selection is serialized with manual changes.
func (m *Manager) evaluate(ctx context.Context, name string, now time.Time, optimize bool) (string, string, error) {
	runtime, err := m.connect()
	if err != nil {
		return "", "", err
	}
	list, err := runtime.Proxies(ctx)
	if err != nil {
		return "", "", err
	}
	group := findSelector(list, name)
	if group == nil {
		return "", "group_missing", nil
	}

	rules := m.settings.GetNodeQuality()
	var historyErr error
	var points map[string][]nodehistory.Point
	var maxAge time.Duration
	if optimize {
		points, historyErr = m.history.Recent(group.All, rules.Samples)
		if historyErr == nil {
			maxAge = 2 * m.settings.GetProbeInterval()
			if maxAge < 15*time.Minute {
				maxAge = 15 * time.Minute
			}
		}
	}
	selected, reason, err := m.chooseLive(ctx, runtime, *group, list, points, rules, now, maxAge)
	if err != nil {
		return "", "", err
	}
	if reason == "healthy" && historyErr != nil {
		return "", "", historyErr
	}
	if !isSwitch(reason) {
		return selected, reason, nil
	}

	// The runtime group can change independently of the manager lock.
	g := m.control(name)
	g.Lock()
	defer g.Unlock()
	if ctx.Err() != nil {
		return "", "", ctx.Err()
	}
	fresh, err := runtime.Proxies(ctx)
	if err != nil {
		return "", "", err
	}
	for _, current := range fresh {
		if current.Name != name || current.Type != "Selector" ||
			current.Now != group.Now || !slices.Contains(current.All, selected) {
			continue
		}
		err := runtime.SelectProxy(ctx, name, selected)
		if err == nil {
			state := m.state(name)
			state.Previous = group.Now
			m.setStatus(name, state)
		}
		return selected, reason, err
	}
	return "", "", fmt.Errorf("group changed during quality evaluation; retrying at next interval")
}

func findSelector(list []clashapi.Proxy, name string) *clashapi.Proxy {
	for i := range list {
		if list[i].Name == name && list[i].Type == "Selector" {
			return &list[i]
		}
	}
	return nil
}

func isSwitch(reason string) bool {
	return reason == "switched" || reason == "fallback_switched" || reason == "failover"
}
