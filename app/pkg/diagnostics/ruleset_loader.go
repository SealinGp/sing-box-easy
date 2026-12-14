package diagnostics

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/ruleset"
	C "github.com/sagernet/sing-box/constant"
	"github.com/sagernet/sing-box/option"
	singjson "github.com/sagernet/sing/common/json"
	"github.com/sagernet/sing/common/json/badoption"
)

// The caller owns the loader and must close any cache file it opens.
func (h *Service) ruleSetLoader(options *option.Options) *ruleset.Loader {
	loader := ruleset.NewLoader(context.Background(), options)
	if h.serviceController != nil {
		loader.EnableCLIFallback(h.serviceController.BinaryPath())
	}
	return loader
}

// Read only what the local matcher needs. Remote sets are looked up by tag
// in the core's cache. Download clients and initial_path are never dialled or
// opened here. The original template stays in the configuration document.
func projectRuleSet(raw json.RawMessage) []option.RuleSet {
	var source struct {
		Type   string                     `json:"type"`
		Tag    badoption.Listable[string] `json:"tag"`
		Format string                     `json:"format"`
		Path   string                     `json:"path"`
		URL    string                     `json:"url"`
	}
	if err := singjson.Unmarshal(raw, &source); err != nil || len(source.Tag) == 0 {
		return nil
	}
	var template string
	switch source.Type {
	case "", C.RuleSetTypeInline:
		// Keep strict decoding of the entire inline condition tree. A failed
		// definition will produce an unknown verdict for references to its tag.
		if len(source.Tag) != 1 {
			return nil
		}
		var fields map[string]json.RawMessage
		if json.Unmarshal(raw, &fields) != nil {
			return nil
		}
		fields["tag"], _ = json.Marshal(source.Tag[0])
		encoded, err := json.Marshal(fields)
		var set option.RuleSet
		if err != nil || singjson.Unmarshal(encoded, &set) != nil {
			return nil
		}
		return []option.RuleSet{set}
	case C.RuleSetTypeLocal:
		template = source.Path
	case C.RuleSetTypeRemote:
		template = source.URL
	default:
		return nil
	}
	if template == "" || (len(source.Tag) > 1 && !strings.Contains(template, "{tag}")) {
		return nil
	}
	sets := make([]option.RuleSet, 0, len(source.Tag))
	for _, tag := range source.Tag {
		if tag == "" {
			return nil
		}
		set := option.RuleSet{Type: source.Type, Tag: tag, Format: source.Format}
		expanded := strings.ReplaceAll(template, "{tag}", tag)
		if source.Type == C.RuleSetTypeLocal {
			set.LocalOptions.Path = expanded
		} else {
			set.RemoteOptions.URL = expanded
		}
		sets = append(sets, set)
	}
	return sets
}
