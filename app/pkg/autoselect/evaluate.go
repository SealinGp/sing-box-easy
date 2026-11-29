package autoselect

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

// evaluate reads the running group, makes a decision and rechecks the group
// immediately before applying a switch. The caller holds mu.
func (m *Manager) evaluate(ctx context.Context, name string, now time.Time) (string, string, error) {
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
	points, err := m.history.Recent(group.All, rules.Samples)
	if err != nil {
		return "", "", err
	}
	maxAge := 2 * m.settings.GetProbeInterval()
	if maxAge < 15*time.Minute {
		maxAge = 15 * time.Minute
	}
	selected, reason, err := m.chooseLive(ctx, runtime, *group, list, points, rules, now, maxAge)
	if err != nil {
		return "", "", err
	}
	if !isSwitch(reason) {
		return selected, reason, nil
	}

	// The runtime group can change independently of the manager lock.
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
