package outbounds

import (
	"context"
	"errors"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/nodetag"
)

// firstExistingTag returns the first candidate tag already present in the
// config, if any.
func firstExistingTag(existingTags map[string]bool, candidates []string) (string, bool) {
	for _, candidate := range candidates {
		if existingTags[candidate] {
			return candidate, true
		}
	}
	return "", false
}

// addOutbounds adds multiple outbounds, skipping duplicates based on existing tags.
//
// If every input outbound is already present (or the input slice is empty),
// the function returns without touching disk — there is no point running the
// write-then-validate cycle on a config that has not changed, and doing so
// would surface unrelated pre-existing validation failures.
func addOutbounds(ctx context.Context, m *config.Manager, outbounds []config.Outbound) (addedTags []string, skippedTags []string, err error) {
	if len(outbounds) == 0 {
		return nil, nil, nil
	}

	// Decide and append while holding the document lock. Concurrent imports
	// of the same share must see the first import's committed tags.
	noChanges := errors.New("all nodes already present")
	err = m.UpdateOutboundsConfig(ctx, func(cfg *config.SingBoxConfig) error {
		existingTags := make(map[string]bool, len(cfg.Outbounds))
		for _, existing := range cfg.Outbounds {
			existingTags[existing.Tag] = true
		}
		for _, outbound := range outbounds {
			candidates := nodetag.OutboundTagCandidates(outbound.Tag, outbound)
			if existing, found := firstExistingTag(existingTags, candidates); found {
				skippedTags = append(skippedTags, existing)
				continue
			}
			outbound.Tag = candidates[0]
			cfg.Outbounds = append(cfg.Outbounds, outbound)
			existingTags[outbound.Tag] = true
			addedTags = append(addedTags, outbound.Tag)
		}
		if len(addedTags) == 0 {
			return noChanges
		}
		return nil
	})
	if errors.Is(err, noChanges) {
		err = nil
	}
	return
}
