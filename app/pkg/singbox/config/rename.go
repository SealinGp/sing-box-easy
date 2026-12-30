package config

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

const maxTagLength = 200

// CheckNewTag validates a tag chosen by the operator. " | " is reserved for the
// identity of subscription nodes.
func CheckNewTag(tag string) error {
	switch {
	case strings.TrimSpace(tag) == "":
		return fault.New(fault.Input, "tag is required")
	case strings.TrimSpace(tag) != tag, strings.ContainsAny(tag, "\r\n\t"):
		return fault.New(fault.Input, "tag must not start or end with spaces or contain line breaks")
	case strings.Contains(tag, " | "):
		return fault.New(fault.Input, `" | " is reserved for subscription nodes`)
	case strings.Contains(tag, "/"):
		// Tags are path segments in the editing API.
		return fault.New(fault.Input, `tag must not contain "/"`)
	case len(tag) > maxTagLength:
		return fault.New(fault.Input, fmt.Sprintf("tag must not exceed %d bytes", maxTagLength))
	}
	return nil
}

// UpdateAndRename applies updateFn, which must keep the old tag, and then moves
// the entity and all of its typed references to the new tag. Both steps share
// one lock, one core check and one history snapshot.
func (m *Manager) UpdateAndRename(
	ctx context.Context,
	key dependency.Key,
	to string,
	updateFn func(map[string]json.RawMessage) error,
) error {
	return m.updateSections(ctx, updateFn, func(raw []byte) ([]byte, error) {
		root, err := dependency.Decode(raw)
		if err != nil {
			return nil, err
		}
		return dependency.Index(root).Rename(key, to)
	})
}
