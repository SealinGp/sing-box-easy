package sections

import (
	"context"
	stdjson "encoding/json"
	"fmt"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

func (h *Service) GetInbounds(ctx context.Context) (any, error) {
	inbounds, err := h.readRawArraySection("inbounds")
	if err != nil {
		return nil, fault.New(fault.Internal, err.Error())
	}
	return map[string]any{"inbounds": inbounds}, nil
}

func (h *Service) GetInboundByTag(ctx context.Context, pathTag string) (any, error) {
	tag := pathTag
	inbounds, err := h.readRawArraySection("inbounds")
	if err != nil {
		return nil, fault.New(fault.Internal, err.Error())
	}
	for _, inbound := range inbounds {
		if rawStringField(inbound, "tag") == tag {
			return inbound, nil
		}
	}
	return nil, fault.New(fault.Missing, "inbound not found")
}

func (h *Service) AddInbound(ctx context.Context, body []byte) (any, error) {
	body, inbound, bindErr := bindInbound(ctx, body)
	if bindErr != nil {
		return nil, bindErr
	}
	if err := validateInbound(inbound); err != nil {
		return nil, fault.New(fault.Input, err.Error())
	}
	err := h.updateRawArraySection(ctx, "inbounds", func(inbounds []stdjson.RawMessage) ([]stdjson.RawMessage, error) {
		for _, existing := range inbounds {
			if rawStringField(existing, "tag") == inbound.Tag {
				return nil, fmt.Errorf("inbound with tag '%s' already exists", inbound.Tag)
			}
		}
		return append(inbounds, cloneRaw(body)), nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{"message": "inbound added successfully", "tag": inbound.Tag}, nil
}

func (h *Service) UpdateInbound(ctx context.Context, body []byte, pathTag string) (any, error) {
	tag := pathTag
	_, inbound, bindErr := bindInbound(ctx, body)
	if bindErr != nil {
		return nil, bindErr
	}
	// A different tag in the body renames the inbound and every reference.
	next := inbound.Tag
	if next == "" {
		next = tag
		inbound.Tag = tag
	}
	if err := validateInbound(inbound); err != nil {
		return nil, fault.New(fault.Input, err.Error())
	}
	raw, err := withRawStringField(body, "tag", tag)
	if err != nil {
		return nil, fault.New(fault.Input, "invalid inbound configuration: "+err.Error())
	}
	replace := func(inbounds []stdjson.RawMessage) ([]stdjson.RawMessage, error) {
		found := false
		updated := make([]stdjson.RawMessage, 0, len(inbounds))
		for _, existing := range inbounds {
			switch rawStringField(existing, "tag") {
			case tag:
				found = true
				updated = append(updated, raw)
				continue
			case next:
				return nil, fault.New(fault.Conflict, fmt.Sprintf("inbound with tag '%s' already exists", next))
			}
			updated = append(updated, existing)
		}
		if !found {
			return nil, fault.New(fault.Missing, "inbound not found")
		}
		return updated, nil
	}
	if next == tag {
		err = h.updateRawArraySection(ctx, "inbounds", replace)
	} else {
		err = h.renameInbound(ctx, tag, next, replace)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"message": "inbound updated successfully", "tag": next}, nil
}

// renameInbound edits the inbound under its old tag, then moves the tag and
// everything that names it in the same transaction.
func (h *Service) renameInbound(ctx context.Context, from, to string, replace func([]stdjson.RawMessage) ([]stdjson.RawMessage, error)) error {
	if err := config.CheckNewTag(to); err != nil {
		return err
	}
	return h.configManager.UpdateAndRename(ctx, dependency.Key{Kind: dependency.Inbound, Tag: from}, to,
		func(sections map[string]stdjson.RawMessage) error {
			var inbounds []stdjson.RawMessage
			if raw := sections["inbounds"]; len(raw) > 0 {
				if err := stdjson.Unmarshal(raw, &inbounds); err != nil {
					return fmt.Errorf("failed to parse inbounds section: %w", err)
				}
			}
			updated, err := replace(inbounds)
			if err != nil {
				return err
			}
			sections["inbounds"], err = stdjson.Marshal(updated)
			return err
		})
}

func (h *Service) DeleteInbound(ctx context.Context, pathTag string) (any, error) {
	tag := pathTag
	err := h.updateRawArraySection(ctx, "inbounds", func(inbounds []stdjson.RawMessage) ([]stdjson.RawMessage, error) {
		updated := make([]stdjson.RawMessage, 0, len(inbounds))
		for _, inbound := range inbounds {
			if rawStringField(inbound, "tag") != tag {
				updated = append(updated, inbound)
			}
		}
		if len(updated) == len(inbounds) {
			return nil, fmt.Errorf("inbound not found")
		}
		return updated, nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{"message": "inbound deleted successfully", "tag": tag}, nil
}
