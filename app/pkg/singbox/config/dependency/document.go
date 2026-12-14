// Package dependency indexes configuration references without decoding through
// the panel's pinned sing-box structs. It never reads files or runs a core.
package dependency

import (
	"bytes"
	"encoding/json"
	"errors"
	"unicode/utf8"
)

// The standard map decoder silently discards duplicate keys. A migration
// would then remove unrelated data without showing that change in the diff.
func readValue(d *json.Decoder) (any, error) {
	token, err := d.Token()
	if err != nil {
		return nil, err
	}
	switch token {
	case json.Delim('{'):
		record := object{}
		for d.More() {
			key, err := d.Token()
			if err != nil {
				return nil, err
			}
			name, ok := key.(string)
			if _, duplicate := record[name]; !ok || duplicate {
				return nil, errors.New("invalid_document")
			}
			value, err := readValue(d)
			if err != nil {
				return nil, err
			}
			record[name] = value
		}
		_, err := d.Token()
		return record, err
	case json.Delim('['):
		entries := []any{}
		for d.More() {
			value, err := readValue(d)
			if err != nil {
				return nil, err
			}
			entries = append(entries, value)
		}
		_, err := d.Token()
		return entries, err
	default:
		return token, nil
	}
}

type object = map[string]any

func Decode(raw []byte) (object, error) {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	value, err := readValue(d)
	root, ok := value.(object)
	if err != nil || !ok || !utf8.Valid(raw) || len(bytes.TrimSpace(raw[d.InputOffset():])) != 0 {
		return nil, errors.New("invalid_document")
	}
	return root, nil
}

func obj(v any) object {
	o, _ := v.(object)
	return o
}

func list(v any) []any {
	a, _ := v.([]any)
	return a
}

func str(v any) string {
	s, _ := v.(string)
	return s
}
