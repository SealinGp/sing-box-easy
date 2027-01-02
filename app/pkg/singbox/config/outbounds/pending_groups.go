package outbounds

import (
	"encoding/json"
	"fmt"
	"slices"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

func (s *Service) checkRule(id, name string, tags []string) error {
	if s.configManager == nil {
		return nil
	}
	doc, err := s.configManager.GetConfigDocument()
	if err != nil {
		return err
	}
	return s.checkPending(doc.Raw, id, name, tags)
}

// A saved group may not be in the running document yet. Overlay its explicit
// choices before checking detour chains, including user-authored selectors.
func (s *Service) checkPending(raw []byte, id, name string, tags []string) error {
	groups, err := s.nodeRulesManager.ListGroups()
	if err != nil {
		return err
	}
	pending := map[string][]string{}
	for _, g := range groups {
		if g.ID != id {
			pending[g.Name] = g.ExtraTags
		}
	}
	if name != "" {
		pending[name] = tags
	}
	return checkEndpointGraph(raw, pending)
}

func checkEndpointGraph(raw []byte, pending map[string][]string) error {
	type node struct {
		Tag, Detour string
		Outbounds   []string
	}
	var doc struct{ Outbounds, Endpoints []node }
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	edges := map[string][]string{}
	for _, n := range slices.Concat(doc.Outbounds, doc.Endpoints) {
		if n.Tag != "" {
			edges[n.Tag] = append(n.Outbounds, n.Detour)
		}
	}
	for _, ep := range doc.Endpoints {
		if _, ok := pending[ep.Tag]; ok {
			return fault.New(fault.Conflict, "endpoint tag already in use: "+ep.Tag)
		}
	}
	for group, tags := range pending {
		edges[group] = tags
	}
	state := map[string]int{}
	var visit func(string) error
	visit = func(tag string) error {
		if tag == "" || state[tag] == 2 {
			return nil
		}
		if state[tag] == 1 {
			return fault.New(fault.Invalid, fmt.Sprintf("group/detour cycle through %q", tag))
		}
		state[tag] = 1
		for _, child := range edges[tag] {
			if err := visit(child); err != nil {
				return err
			}
		}
		state[tag] = 2
		return nil
	}
	for tag := range pending {
		if err := visit(tag); err != nil {
			return err
		}
	}
	return nil
}
