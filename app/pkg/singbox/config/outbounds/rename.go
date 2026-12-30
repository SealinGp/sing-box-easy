package outbounds

import (
	"context"
	"fmt"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/sagernet/sing-box/option"
)

// replaceOutbound swaps the outbound stored under tag for next.
func (h *Service) replaceOutbound(tag string, next option.Outbound) func(*config.SingBoxConfig) error {
	return func(cfg *config.SingBoxConfig) error {
		if err := h.editable(map[string]struct{}{tag: {}, next.Tag: {}}); err != nil {
			return err
		}
		found := false
		updated := make([]config.Outbound, 0, len(cfg.Outbounds))
		for _, existing := range cfg.Outbounds {
			switch existing.Tag {
			case tag:
				found = true
				updated = append(updated, next)
				continue
			case next.Tag:
				return tagTaken(next.Tag)
			}
			updated = append(updated, existing)
		}
		if !found {
			return fmt.Errorf("outbound not found")
		}
		cfg.Outbounds = updated
		return nil
	}
}

// renameOutbound shares the rename path of subscription refreshes: groups,
// route rules, DNS detours and the default outbound follow the new tag.
func (h *Service) renameOutbound(ctx context.Context, tag string, next option.Outbound) error {
	if err := config.CheckNewTag(next.Tag); err != nil {
		return err
	}
	if strings.Contains(tag, " | ") {
		return fault.New(fault.Conflict, "a subscription manages this node; its tag cannot be changed here")
	}
	for _, endpoint := range h.endpointRefs() {
		if endpoint.Tag == next.Tag {
			return tagTaken(next.Tag)
		}
	}
	return h.configManager.ReconcileOutbounds(ctx, nil, map[string]string{tag: next.Tag}, h.replaceOutbound(tag, next))
}

func tagTaken(tag string) error {
	return fault.New(fault.Conflict, fmt.Sprintf("outbound with tag '%s' already exists", tag))
}
