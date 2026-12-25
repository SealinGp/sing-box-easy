package autoselect

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/clashapi"
)

func TestManualHoldStillRecoversBeforeOptimization(t *testing.T) {
	m, _, r, _ := managerFixture(t)
	ctx := context.Background()
	_, _ = m.Configure(ctx, "g", Policy{true, 1800})
	if err := m.Manual("g", "a", func() error { r.now = "a"; return nil }); err != nil {
		t.Fatal(err)
	}
	next := m.state("g").NextCheck
	m.Tick(ctx, next)
	if s := m.state("g"); s.Reason != "manual_hold" || !s.Enabled {
		t.Fatal(s)
	}
	r.now = ""
	m.Tick(ctx, next.Add(healthInterval))
	if r.switched != 1 || m.state("g").Reason != "failover" {
		t.Fatal(m.state("g"))
	}
}

func TestControllerRetryAndFailedManual(t *testing.T) {
	m, _, _, now := managerFixture(t)
	ctx := context.Background()
	_, _ = m.Configure(ctx, "g", Policy{true, 1800})
	before := m.state("g")
	if m.Manual("g", "b", func() error { return errors.New("rejected") }) == nil || before != m.state("g") {
		t.Fatal("failed selection changed state")
	}
	m.connect = func() (Runtime, error) { return nil, errors.New("offline") }
	m.Tick(ctx, now)
	state := m.state("g")
	if state.Reason != "error" || state.NextCheck.Sub(now) > 15*time.Second {
		t.Fatal(state)
	}
}

type independentRuntime struct {
	fakeRuntime
	entered chan struct{}
	fast    chan struct{}
}

func (r *independentRuntime) Proxies(context.Context) ([]clashapi.Proxy, error) {
	return []clashapi.Proxy{{Name: "slow", Type: "Selector", Now: "a"}, {Name: "fast", Type: "Selector", Now: "b"}}, nil
}
func (r *independentRuntime) Delay(ctx context.Context, tag, _ string, _ time.Duration) (int, error) {
	if tag == "a" {
		close(r.entered)
		<-ctx.Done()
		return 0, ctx.Err()
	}
	close(r.fast)
	return 50, nil
}
func TestSlowGroupDoesNotBlockManualOrOtherGroup(t *testing.T) {
	m, _, _, now := managerFixture(t)
	r := &independentRuntime{entered: make(chan struct{}), fast: make(chan struct{})}
	m.connect = func() (Runtime, error) { return r, nil }
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	for _, name := range []string{"slow", "fast"} {
		if _, err := m.Configure(ctx, name, Policy{true, 300}); err != nil {
			t.Fatal(err)
		}
	}
	done := make(chan struct{})
	go func() { defer close(done); m.Tick(ctx, now) }()
	for _, ch := range []chan struct{}{r.entered, r.fast} {
		select {
		case <-ch:
		case <-ctx.Done():
			t.Fatal("blocked group")
		}
	}
	if err := m.Manual("slow", "b", func() error { return nil }); err != nil {
		t.Fatal(err)
	}
	<-done
	if ctx.Err() != nil || m.state("slow").Reason != "manual_hold" {
		t.Fatal(m.Statuses())
	}
}

type slowCandidates struct{ fakeRuntime }

func (slowCandidates) Delay(ctx context.Context, tag, _ string, _ time.Duration) (int, error) {
	if tag == "node5" {
		return 50, nil
	}
	if len(tag) == 5 && tag < "node5" {
		<-ctx.Done()
		return 0, ctx.Err()
	}
	return 0, clashapi.ErrDelayFailed
}

func TestResumeLargeGroupAfterTimeout(t *testing.T) {
	m, _, _, _ := managerFixture(t)
	group := clashapi.Proxy{Name: "big", Now: "dead"}
	var list []clashapi.Proxy
	for i := 0; i < 99; i++ {
		tag := fmt.Sprintf("node%d", i)
		group.All = append(group.All, tag)
		list = append(list, clashapi.Proxy{Name: tag, Type: "VLESS"})
	}
	for round := 0; round < 2; round++ {
		ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
		node, _, err := m.failover(ctx, &slowCandidates{}, group, list)
		cancel()
		if round == 0 && !errors.Is(err, context.DeadlineExceeded) {
			t.Fatal(node, err)
		}
		if round == 1 && (err != nil || node != "node5") {
			t.Fatal(node, err)
		}
	}
}
