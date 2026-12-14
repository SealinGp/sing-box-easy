package sections

import (
	"encoding/json"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

func ruleListSnapshot(section map[string]json.RawMessage) map[string]any {
	return map[string]any{"rules": rawList(section, "rules"), "revision": ruleSetRevision(section["rules"])}
}

// Check the same ordered list under the document lock as the indexed edit.
// Older API clients can still omit If-Match.
func checkRuleList(section map[string]json.RawMessage, expected string) error {
	if expected != "" && expected != ruleSetRevision(section["rules"]) {
		return fault.New(fault.Conflict, "rules changed since review, reload before editing")
	}
	return nil
}
