package apiv1

import (
	"errors"
	"fmt"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription"
	"testing"
)

func TestRefreshFailureReason(t *testing.T) {
	for e, want := range map[error]string{subscription.ErrFetch: "fetch_failed", subscription.ErrEmptyFeed: "empty_feed", subscription.ErrRefreshRestart: "restart_failed", errors.New("failed to fetch nodes"): "check_required"} {
		if got := refreshFailureReason(fmt.Errorf("context: %w", e)); got != want {
			t.Errorf("reason %q want %q", got, want)
		}
	}
}
