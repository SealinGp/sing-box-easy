package trafficpolicy

import (
	"context"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

// Impact compares the candidate raw edit against current managed ownership.
// It is read-only; reconciliation is derived from the next snapshot, including
// after rollbacks and changes made outside the panel.
func (s *Service) Impact(ctx context.Context, raw []byte) ([]Policy, error) {
	candidate, err := decode(raw)
	if err != nil {
		return nil, err
	}
	result := []Policy{}
	err = s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, _ func(config.ConfigDocument) error) error {
		state, err := s.load(doc.Raw)
		if err != nil {
			return err
		}
		current, _ := decode(doc.Raw)
		for _, p := range state.Policies {
			status := reportedStatus(p, state, candidate)
			if status != reportedStatus(p, state, current) {
				p.Status = status
				result = append(result, p)
			}
		}
		return nil
	})
	return result, err
}

// SaveRaw prevents a raw edit from hiding managed-policy impact. The revision
// returned by ImpactPlan is the explicit acknowledgment of that exact snapshot.
func (s *Service) SaveRaw(ctx context.Context, raw []byte, expected string) error {
	return s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, save func(config.ConfigDocument) error) error {
		state, err := s.load(doc.Raw)
		if err != nil {
			return err
		}
		current, err := decode(doc.Raw)
		if err != nil {
			return err
		}
		candidate, err := decode(raw)
		if err != nil {
			return err
		}
		if expected != "" && expected != revision(current, state) {
			return fmt.Errorf("configuration changed; review the raw edit again")
		}
		for _, p := range state.Policies {
			if reportedStatus(p, state, current) != reportedStatus(p, state, candidate) && expected == "" {
				return fmt.Errorf("raw edit affects managed traffic policies; review its impact before saving")
			}
		}
		if err := guardMetadata(state, doc.Raw, raw); err != nil {
			return err
		}
		return save(config.ConfigDocument{Raw: raw})
	})
}

// ImpactPlan includes the revision that must be acknowledged when saving.
func (s *Service) ImpactPlan(ctx context.Context, raw []byte) (map[string]any, error) {
	var out map[string]any
	candidate, err := decode(raw)
	if err != nil {
		return nil, err
	}
	err = s.manager.WithDocumentLock(ctx, func(doc config.ConfigDocument, _ func(config.ConfigDocument) error) error {
		state, err := s.load(doc.Raw)
		if err != nil {
			return err
		}
		current, _ := decode(doc.Raw)
		affected := []Policy{}
		for _, p := range state.Policies {
			status := reportedStatus(p, state, candidate)
			if status != reportedStatus(p, state, current) {
				p.Status = status
				affected = append(affected, p)
			}
		}
		out = map[string]any{"revision": revision(current, state), "policies": affected}
		return nil
	})
	return out, err
}
