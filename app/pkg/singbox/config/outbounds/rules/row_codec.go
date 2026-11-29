package rules

import (
	"encoding/json"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules/repo"
)

func filterFromRow(r *repo.FilterRule) (*Filter, error) {
	matchers, err := unmarshalMatchers(r.Matchers)
	if err != nil {
		return nil, fmt.Errorf("filter %q has invalid matchers: %w", r.ID, err)
	}
	excludes, err := unmarshalMatchers(r.Excludes)
	if err != nil {
		return nil, fmt.Errorf("filter %q has invalid excludes: %w", r.ID, err)
	}
	// Both lists are arrays on the wire, never `null`. The seeded fallback row
	// has no excludes column value at all, so it alone came back as
	// `"excludes": null` beside every other filter's `[]` (#14) — one more
	// shape for each client to special-case.
	if matchers == nil {
		matchers = []Matcher{}
	}
	if excludes == nil {
		excludes = []Matcher{}
	}
	filter := &Filter{
		ID:            r.ID,
		Name:          r.Name,
		Matchers:      matchers,
		Excludes:      excludes,
		OutboundType:  NormalizeOutboundType(r.OutboundType),
		Priority:      r.Priority,
		IsFallback:    r.IsFallback,
		TestURL:       r.TestURL,
		TestInterval:  r.TestInterval,
		TestTolerance: r.TestTolerance,
		CreatedAt:     r.CreatedAt,
		UpdatedAt:     r.UpdatedAt,
	}
	// A urltest filter reports the settings it actually RUNS with.
	//
	// The defaults were applied only when the config was built (BuildSpecs calls
	// URLTestSettings), so a row that never stored them — the seeded fallback,
	// which no form ever saved — was served as `test_url: ""`, `test_interval:
	// ""`, `test_tolerance: 0` while its generated group probed gstatic every
	// 3m with a tolerance of 200. The API contradicted the config it produced,
	// and the edit form opened on three blank fields for values that were set.
	//
	// Filled on read rather than by a migration: it covers rows that already
	// exist, and a later change to a default reaches every filter that never
	// chose its own value. A selector has no health check, so it is left as
	// stored.
	if filter.OutboundType == OutboundTypeURLTest {
		filter.TestURL, filter.TestInterval, filter.TestTolerance = filter.URLTestSettings()
	}
	return filter, nil
}

func groupFromRow(r *repo.GroupRule) (*Group, error) {
	ids, err := unmarshalIDs(r.FilterIDs)
	if err != nil {
		return nil, fmt.Errorf("group %q has invalid filter_ids: %w", r.ID, err)
	}
	extras, err := unmarshalIDs(r.ExtraTags)
	if err != nil {
		return nil, fmt.Errorf("group %q has invalid extra_tags: %w", r.ID, err)
	}
	return &Group{
		ID:        r.ID,
		Name:      r.Name,
		FilterIDs: ids,
		ExtraTags: extras,
		Priority:  r.Priority,
		CreatedAt: r.CreatedAt,
		UpdatedAt: r.UpdatedAt,
	}, nil
}

func marshalMatchers(ms []Matcher) (string, error) {
	if ms == nil {
		ms = []Matcher{}
	}
	b, err := json.Marshal(ms)
	if err != nil {
		return "", fmt.Errorf("failed to encode matchers: %w", err)
	}
	return string(b), nil
}

func unmarshalMatchers(s string) ([]Matcher, error) {
	if s == "" {
		return nil, nil
	}
	var ms []Matcher
	if err := json.Unmarshal([]byte(s), &ms); err != nil {
		return nil, err
	}
	return ms, nil
}

func marshalIDs(ids []string) (string, error) {
	if ids == nil {
		ids = []string{}
	}
	b, err := json.Marshal(ids)
	if err != nil {
		return "", fmt.Errorf("failed to encode tag list: %w", err)
	}
	return string(b), nil
}

func unmarshalIDs(s string) ([]string, error) {
	if s == "" {
		return nil, nil
	}
	var ids []string
	if err := json.Unmarshal([]byte(s), &ids); err != nil {
		return nil, err
	}
	return ids, nil
}
