package diagnostics

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/route"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	C "github.com/sagernet/sing-box/constant"
	"github.com/sagernet/sing-box/option"
	singjson "github.com/sagernet/sing/common/json"
)

// Each probe takes a single snapshot. Never marshal these partial options
// back into a configuration file.
type probeConfig struct {
	options              option.Options
	dns, route, inbounds json.RawMessage
	revision             [sha256.Size]byte
}

func (h *Service) probeConfig() (*probeConfig, error) {
	document, err := h.configManager.GetConfigDocument()
	if err != nil {
		return nil, err
	}
	type target struct {
		Tag string `json:"tag"`
	}
	var source struct {
		DNS          json.RawMessage `json:"dns"`
		Route        json.RawMessage `json:"route"`
		Inbounds     json.RawMessage `json:"inbounds"`
		Outbounds    []target        `json:"outbounds"`
		Endpoints    []target        `json:"endpoints"`
		Experimental struct {
			ClashAPI  config.ClashAPISettings `json:"clash_api"`
			CacheFile struct {
				Enabled bool   `json:"enabled"`
				Path    string `json:"path"`
				CacheID string `json:"cache_id"`
			} `json:"cache_file"`
		} `json:"experimental"`
	}
	if err := json.Unmarshal(document.Raw, &source); err != nil {
		return nil, fmt.Errorf("read probe settings: %w", err)
	}
	snapshot := &probeConfig{
		dns:      source.DNS,
		route:    source.Route,
		inbounds: source.Inbounds,
		revision: sha256.Sum256(document.Raw),
	}
	if len(snapshot.dns) == 0 {
		snapshot.dns = json.RawMessage("{}")
	}
	clash := source.Experimental.ClashAPI
	cache := source.Experimental.CacheFile
	snapshot.options.Experimental = &option.ExperimentalOptions{
		ClashAPI:  &option.ClashAPIOptions{ExternalController: clash.ExternalController, Secret: clash.Secret},
		CacheFile: &option.CacheFileOptions{Enabled: cache.Enabled, Path: cache.Path, CacheID: cache.CacheID},
	}
	for _, out := range source.Outbounds {
		snapshot.options.Outbounds = append(snapshot.options.Outbounds, option.Outbound{Tag: out.Tag})
	}
	for _, ep := range source.Endpoints {
		snapshot.options.Endpoints = append(snapshot.options.Endpoints, option.Endpoint{Tag: ep.Tag})
	}
	var routing struct {
		Final   string            `json:"final"`
		Rules   []json.RawMessage `json:"rules"`
		RuleSet []json.RawMessage `json:"rule_set"`
	}
	if len(source.Route) > 0 {
		if err := json.Unmarshal(source.Route, &routing); err != nil {
			return nil, fmt.Errorf("read route settings: %w", err)
		}
	}
	options := &option.RouteOptions{Final: routing.Final}
	for _, raw := range routing.RuleSet {
		options.RuleSet = append(options.RuleSet, projectRuleSet(raw)...)
	}
	for _, raw := range routing.Rules {
		options.Rules = append(options.Rules, projectRouteRule(raw))
	}
	snapshot.options.Route = options
	return snapshot, nil
}

// The pinned decoder expects integer fallback_delay. Dial timing is
// irrelevant to matching. Always decode every condition strictly, including
// nested logical rules. Leave undecodable rules at their original indices.
func projectRouteRule(raw json.RawMessage) option.Rule {
	var rule option.Rule
	if string(raw) != "null" && singjson.Unmarshal(raw, &rule) == nil {
		return rule
	}

	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return route.UnsupportedRule()
	}
	if _, present := fields["fallback_delay"]; !present {
		return route.UnsupportedRule()
	}
	var action string
	if value, ok := fields["action"]; ok && json.Unmarshal(value, &action) != nil {
		return route.UnsupportedRule()
	}
	if action != "" && action != C.RuleActionTypeRoute && action != C.RuleActionTypeRouteOptions {
		return route.UnsupportedRule()
	}
	delete(fields, "fallback_delay")

	// route-options rejects an empty action when delay was its only option.
	// Decode the shared fields as a route, then restore the nonterminal action.
	delete(fields, "action")
	encoded, err := json.Marshal(fields)
	var projected option.Rule
	if err != nil || singjson.Unmarshal(encoded, &projected) != nil {
		return route.UnsupportedRule()
	}
	if action == C.RuleActionTypeRouteOptions {
		target := &projected.DefaultOptions.RuleAction
		if projected.Type == C.RuleTypeLogical {
			target = &projected.LogicalOptions.RuleAction
		}
		*target = option.RuleAction{
			Action:              action,
			RouteOptionsOptions: option.RouteOptionsActionOptions(target.RouteOptions.RawRouteOptionsActionOptions),
		}
	}
	return projected
}
