package autoselect

import (
	"context"
	"errors"
	"sort"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/nodehistory"
	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

// probe records only confirmed results. Controller failures abort the decision.
func (m *Manager) probe(ctx context.Context, runtime Runtime, tag string) (int, error) {
	select {
	case m.probes <- struct{}{}:
		defer func() { <-m.probes }()
	case <-ctx.Done():
		return 0, ctx.Err()
	}
	delay, err := runtime.Delay(ctx, tag, clashapi.DefaultDelayURL, 5*time.Second)
	if err != nil && !errors.Is(err, clashapi.ErrDelayFailed) {
		return 0, err
	}
	if err != nil {
		delay = 0
	}
	if store, ok := m.history.(interface {
		RecordBatch([]nodehistory.Measurement) error
	}); ok {
		err = store.RecordBatch([]nodehistory.Measurement{{
			Tag:     tag,
			SubID:   nodehistory.SubscriptionID(tag),
			TestURL: clashapi.DefaultDelayURL,
			Source:  "auto-selection",
			At:      time.Now(),
			Delay:   delay,
			Success: delay > 0,
		}})
		if err != nil {
			return 0, err
		}
	}
	return delay, nil
}

// chooseLive separates emergency failover from performance switches. A healthy
// incumbent can only be replaced after confirmation on a later check.
func (m *Manager) chooseLive(
	ctx context.Context,
	runtime Runtime,
	group clashapi.Proxy,
	list []clashapi.Proxy,
	history map[string][]nodehistory.Point,
	rules settings.NodeQuality,
	now time.Time,
	maxAge time.Duration,
) (string, string, error) {
	current, err := m.probe(ctx, runtime, group.Now)
	if err != nil {
		return "", "", err
	}
	if current == 0 {
		current, err = m.probe(ctx, runtime, group.Now)
		if err != nil {
			return "", "", err
		}
	}
	if current == 0 {
		m.pending.Delete(group.Name)
		return m.failover(ctx, runtime, group, list)
	}

	if maxAge == 0 {
		return group.Now, "healthy", nil
	}
	selected, reason := Decide(group, list, history, rules, now, maxAge)
	if !isSwitch(reason) {
		m.pending.Delete(group.Name)
		return group.Now, reason, nil
	}

	state := m.state(group.Name)
	if now.Sub(state.LastSwitched) < 5*time.Minute {
		return group.Now, "cooldown", nil
	}
	if prior, _ := m.pending.Load(group.Name); prior != selected {
		m.pending.Store(group.Name, selected)
		return group.Now, "confirming", nil
	}

	delay, err := m.probe(ctx, runtime, selected)
	if err != nil {
		return "", "", err
	}
	m.pending.Delete(group.Name)
	// Require both an absolute and a relative improvement to reduce churn.
	if delay <= 0 || current-delay < 50 || delay*100 > current*80 {
		return group.Now, "no_improvement", nil
	}
	return selected, reason, nil
}

// failover probes members concurrently with a bounded fan-out. A fresh successful result
// allows emergency recovery even when a node has insufficient or stale history.
func (m *Manager) failover(ctx context.Context, runtime Runtime, group clashapi.Proxy, list []clashapi.Proxy) (string, string, error) {
	eligible := map[string]bool{}
	for _, p := range list {
		eligible[p.Name] = isCandidateProxy(p)
	}
	g := m.control(group.Name)
	start := g.cursor
	var mu sync.Mutex
	var wg sync.WaitGroup
	slots := make(chan struct{}, 5)
	type result struct {
		tag   string
		delay int
	}
	var results []result
	var failure error
	for i := range group.All {
		index := (start + i) % len(group.All)
		tag := group.All[index]
		if tag == group.Now || !eligible[tag] {
			continue
		}
		if ctx.Err() != nil {
			wg.Wait()
			return "", "", ctx.Err()
		}
		select {
		case slots <- struct{}{}:
		case <-ctx.Done():
			wg.Wait()
			return "", "", ctx.Err()
		}
		if ctx.Err() != nil {
			<-slots
			wg.Wait()
			return "", "", ctx.Err()
		}
		mu.Lock()
		recovered := len(results) > 0
		mu.Unlock()
		if recovered {
			<-slots
			break
		}
		g.cursor = (index + 1) % len(group.All)
		wg.Add(1)
		go func(tag string) {
			defer wg.Done()
			defer func() { <-slots }()
			delay, err := m.probe(ctx, runtime, tag)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				failure = err
			}
			if err == nil && delay > 0 {
				results = append(results, result{tag, delay})
			}
		}(tag)
	}
	wg.Wait()
	if len(results) == 0 {
		if failure != nil {
			return "", "", failure
		}
		return group.Now, "no_healthy_candidate", nil
	}
	sort.Slice(results, func(i, j int) bool {
		if results[i].delay != results[j].delay {
			return results[i].delay < results[j].delay
		}
		return results[i].tag < results[j].tag
	})
	return results[0].tag, "failover", nil
}
