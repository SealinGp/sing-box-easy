package changes

import (
	"encoding/json"
	"errors"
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
