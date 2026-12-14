package subscription

import (
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/internal/probe"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/model"
)

// LatestExitHealth reads the in-memory sample without scheduling new traffic.
func (s *Service) LatestExitHealth(id, tag string) *model.ExitHealth {
	if s.probeRunner == nil || !model.TagBelongsToSubscription(tag, id) {
		return nil
	}
	return exitHealth(s.probeRunner.LatestNodes(id), tag)
}

func exitHealth(sample *probe.Snapshot, tag string) *model.ExitHealth {
	if sample == nil || sample.At.IsZero() {
		return nil
	}
	health := &model.ExitHealth{
		At: sample.At.UnixMilli(), Total: sample.Sample.Total, Reachable: sample.Sample.Reachable,
		Skipped: sample.Sample.Skipped, State: "unknown",
	}
	for _, node := range sample.Results {
		if node.Tag != tag {
			continue
		}
		switch {
		case node.Skipped:
			health.State = "skipped"
		case node.Reachable():
			health.State = "reachable"
			health.DelayMS = node.DelayMs
		default:
			health.State = "failed"
		}
		break
	}
	return health
}
