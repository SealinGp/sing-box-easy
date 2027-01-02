package outbounds

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

type EndpointSummary struct {
	EndpointRef
	Address    []string               `json:"address"`
	ListenPort int                    `json:"listen_port"`
	Peers      int                    `json:"peers"`
	References []dependency.Reference `json:"references"`
	Groups     []string               `json:"groups"`
}

func (s *Service) endpointGroups() (map[string][]string, error) {
	byTag := map[string][]string{}
	if s.nodeRulesManager == nil {
		return byTag, nil
	}
	groups, err := s.nodeRulesManager.ListGroups()
	if err != nil {
		return nil, err
	}
	for _, g := range groups {
		for _, tag := range g.ExtraTags {
			byTag[tag] = append(byTag[tag], g.Name)
		}
	}
	return byTag, nil
}

func (s *Service) ListEndpoints() ([]EndpointSummary, error) {
	doc, err := s.configManager.GetConfigDocument()
	if err != nil {
		return nil, err
	}
	groups, err := s.endpointGroups()
	if err != nil {
		return nil, err
	}
	return summarizeEndpoints(doc.Raw, groups)
}

func summarizeEndpoints(raw []byte, groups map[string][]string) ([]EndpointSummary, error) {
	root, err := dependency.Decode(raw)
	if err != nil {
		return nil, err
	}
	graph := dependency.Index(root)
	result := []EndpointSummary{}
	entries, _ := root["endpoints"].([]any)
	for _, entry := range entries {
		obj, _ := entry.(map[string]any)
		tag, _ := obj["tag"].(string)
		kind, _ := obj["type"].(string)
		peers, _ := obj["peers"].([]any)
		port, _ := obj["listen_port"].(json.Number)
		n, _ := port.Int64()
		item := EndpointSummary{EndpointRef: EndpointRef{tag, kind}, ListenPort: int(n), Peers: len(peers), Groups: groups[tag]}
		switch a := obj["address"].(type) {
		case string:
			item.Address = []string{a}
		case []any:
			for _, v := range a {
				if ip, ok := v.(string); ok {
					item.Address = append(item.Address, ip)
				}
			}
		}
		item.References = graph.References(dependency.Key{Kind: dependency.Outbound, Tag: tag})
		inbound := dependency.Key{Kind: dependency.Inbound, Tag: tag}
		if !graph.Has(inbound) {
			item.References = append(item.References, graph.References(inbound)...)
		}
		result = append(result, item)
	}
	return result, nil
}

func endpointItems(raw json.RawMessage) ([]json.RawMessage, error) {
	var items []json.RawMessage
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &items); err != nil {
			return nil, err
		}
	}
	return items, nil
}

func endpointAt(items []json.RawMessage, tag string) (int, error) {
	index := -1
	for i, raw := range items {
		var e EndpointRef
		if err := json.Unmarshal(raw, &e); err != nil {
			return -1, err
		}
		if e.Tag == tag && tag != "" {
			if index >= 0 {
				return -1, fault.New(fault.Conflict, "ambiguous endpoint tag")
			}
			index = i
		}
	}
	if index < 0 {
		return -1, fault.New(fault.Missing, "endpoint not found")
	}
	return index, nil
}

func (s *Service) Endpoint(tag string) (json.RawMessage, error) {
	raw, _, err := s.configManager.GetConfigSection("endpoints")
	if err != nil {
		return nil, err
	}
	items, err := endpointItems(raw)
	if err != nil {
		return nil, err
	}
	index, err := endpointAt(items, tag)
	if err != nil {
		return nil, err
	}
	return items[index], nil
}

// A nil body deletes the old tag. An empty old tag creates an endpoint.
func (s *Service) SaveEndpoint(ctx context.Context, old string, body []byte) (any, error) {
	var ref EndpointRef
	if body != nil {
		_, err := dependency.Decode(body)
		if err != nil || json.Unmarshal(body, &ref) != nil || strings.TrimSpace(ref.Tag) == "" || ref.Type == "" {
			return nil, fault.New(fault.Invalid, "endpoint type and tag required")
		}
		if err := s.editable(map[string]struct{}{ref.Tag: {}}); err != nil {
			return nil, err
		}
	}
	err := s.configManager.UpdateConfigSections(ctx, func(parts map[string]json.RawMessage) error {
		items, err := endpointItems(parts["endpoints"])
		if err != nil {
			return err
		}
		idx := -1
		if old != "" {
			idx, err = endpointAt(items, old)
			if err != nil {
				return err
			}
		}
		switch {
		case body == nil && idx >= 0:
			items = append(items[:idx], items[idx+1:]...)
		case idx >= 0:
			items[idx] = body
		case body != nil:
			items = append(items, body)
		default:
			return fault.New(fault.Invalid, "missing endpoint")
		}
		parts["endpoints"], err = json.Marshal(items)
		if err != nil {
			return err
		}
		if body != nil && s.nodeRulesManager != nil {
			raw, err := json.Marshal(parts)
			if err != nil {
				return err
			}
			return s.checkPending(raw, "", "", nil)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return ref, nil
}
