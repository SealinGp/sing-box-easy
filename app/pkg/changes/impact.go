package changes

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
)

type Impact struct {
	Revision  string                 `json:"revision"`
	Consumers []dependency.Reference `json:"consumers"`
	Owners    []string               `json:"owners"`
	Opaque    bool                   `json:"opaque"`
}

type policyOwners interface {
	ManagedConsumers([]byte, string, string) ([]string, error)
}

func (s *Service) SetRules(rules outbounds.RulesProvider) { s.rules = rules }

func (s *Service) impact(raw []byte, k dependency.Key, replacement string) (Impact, error) {
	result := Impact{Revision: digest(raw), Owners: []string{}}
	doc, err := dependency.Decode(raw)
	if err != nil {
		return result, err
	}
	graph := dependency.Index(doc)
	if k.Tag == "" || !graph.Has(k) {
		return result, errors.New("invalid_rename")
	}
	result.Consumers = graph.Consumers(k)
	result.Opaque = graph.Opaque(k)
	if policies, ok := s.policies.(policyOwners); ok {
		refs, err := policies.ManagedConsumers(raw, k.Kind, k.Tag)
		if err != nil {
			return result, err
		}
		result.Owners = append(result.Owners, refs...)
	}
	if k.Kind == dependency.Outbound {
		if strings.Contains(k.Tag, " | ") {
			result.Owners = append(result.Owners, "subscription")
		}
		if s.rules != nil {
			filters, err := s.rules.ListFilters()
			if err != nil {
				return result, err
			}
			groups, err := s.rules.ListGroups()
			if err != nil {
				return result, err
			}
			for _, f := range filters {
				if f.Name == k.Tag || replacement != "" && f.Name == replacement {
					result.Owners = append(result.Owners, "filter · "+f.Name)
				}
			}
			for _, g := range groups {
				if g.Name == k.Tag || replacement != "" && g.Name == replacement {
					result.Owners = append(result.Owners, "group · "+g.Name)
				}
				for _, v := range g.ExtraTags {
					if v == k.Tag || replacement != "" && v == replacement {
						result.Owners = append(result.Owners, "group · "+g.Name)
					}
				}
			}
		}
	}
	return result, nil
}

func (s *Service) Impact(ctx context.Context, k dependency.Key) (Impact, error) {
	var result Impact
	err := s.manager.WithChange(ctx, func(tx *config.ChangeTx) error {
		var err error
		result, err = s.impact(tx.Document.Raw, k, "")
		return err
	})
	return result, err
}

func (s *Service) candidate(raw []byte, req Request) (Preview, []byte, error) {
	if req.Mode == "migration" {
		return migration(raw, req)
	}
	if req.Mode != "rename" {
		return build(raw, req)
	}
	p := Preview{Mode: req.Mode, Revision: digest(raw), Source: req.Source, Kind: req.Kind, Name: req.Name}
	if req.Revision != p.Revision {
		return p, nil, errStale
	}
	switch req.Kind {
	case dependency.DNS, dependency.Inbound, dependency.Outbound:
	default:
		return p, nil, errors.New("invalid_rename")
	}
	if strings.Contains(req.Name, " | ") {
		return p, nil, errors.New("invalid_rename")
	}
	k := dependency.Key{Kind: req.Kind, Tag: req.Source}
	impact, err := s.impact(raw, k, req.Name)
	if err != nil {
		return p, nil, err
	}
	if len(impact.Owners) > 0 {
		return p, nil, errors.New("managed")
	}
	if impact.Opaque {
		return p, nil, errors.New("opaque_reference")
	}
	root, err := dependency.Decode(raw)
	if err != nil {
		return p, nil, err
	}
	graph := dependency.Index(root)
	if k.Kind == dependency.Outbound {
		// Selector choices are runtime state outside the JSON. Check each
		// affected selector before commit and again after the new launch.
		affected := map[string]bool{k.Tag: true}
		for _, r := range impact.Consumers {
			if r.Owner.Kind == dependency.Outbound {
				affected[r.Owner.Tag] = true
			}
		}
		for _, v := range items(root["outbounds"]) {
			o := obj(v)
			if tag := str(o["tag"]); o["type"] == "selector" && affected[tag] {
				p.Groups = append(p.Groups, tag)
			}
		}
	}
	p.Edits = []Edit{{Path: graph.Path(k) + ".tag", Tags: []string{k.Tag}}}
	for _, r := range impact.Consumers {
		if r.Target == k {
			p.Edits = append(p.Edits, Edit{Path: r.Path, Tags: []string{k.Tag}})
		}
	}
	next, err := graph.Rename(k, req.Name)
	if err != nil {
		return p, nil, err
	}
	p.Candidate = digest(next)
	return p, next, nil
}

func (s *Service) rulesRevision() (string, error) {
	if s.rules == nil {
		return "", nil
	}
	filters, err := s.rules.ListFilters()
	if err != nil {
		return "", errStale
	}
	groups, err := s.rules.ListGroups()
	if err != nil {
		return "", errStale
	}
	raw, err := json.Marshal([]any{filters, groups})
	if err != nil {
		return "", errStale
	}
	return digest(raw), nil
}
