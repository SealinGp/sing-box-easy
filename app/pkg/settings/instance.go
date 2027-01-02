package settings

import (
	"encoding/json"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

type Instance struct {
	Name  string   `json:"name"`
	Roles []string `json:"roles"`
}

func (s *Service) Instance() (Instance, error) {
	var p Instance
	raw, err := s.settingsManager.Get("instance_identity")
	if errors.Is(err, ErrSettingNotFound) {
		return p, nil
	}
	if err != nil {
		return p, err
	}
	err = json.Unmarshal([]byte(raw), &p)
	return p, err
}
func (s *Service) SaveInstance(p Instance) (Instance, error) {
	p.Name = strings.TrimSpace(p.Name)
	if utf8.RuneCountInString(p.Name) > 64 || strings.IndexFunc(p.Name, unicode.IsControl) >= 0 {
		return p, fault.New(fault.Invalid, "invalid instance name")
	}
	seen := map[string]bool{}
	for _, r := range p.Roles {
		switch r {
		case "gateway", "client", "relay", "exit", "tunnel", "server":
		default:
			return p, fault.New(fault.Invalid, "unknown role")
		}
		if seen[r] {
			return p, fault.New(fault.Invalid, "duplicate role")
		}
		seen[r] = true
	}
	data, err := json.Marshal(p)
	if err != nil {
		return p, err
	}
	return p, s.settingsManager.Set("instance_identity", string(data))
}
