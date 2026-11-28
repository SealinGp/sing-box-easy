package settings

import (
	"context"
	"net/netip"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

const deviceLabelPrefix = "device_label:"

type DeviceLabelCommand struct {
	IP   string `json:"ip"`
	Name string `json:"name"`
}

// Each IP is an independent setting: editing one device cannot overwrite another.
func (s *Service) GetDeviceLabels(ctx context.Context) (map[string]string, error) {
	all, err := s.settingsManager.All()
	if err != nil {
		return nil, fault.New(fault.Internal, err.Error())
	}
	labels := make(map[string]string)
	for key, value := range all {
		if strings.HasPrefix(key, deviceLabelPrefix) {
			labels[strings.TrimPrefix(key, deviceLabelPrefix)] = value
		}
	}
	return labels, nil
}

func (s *Service) SetDeviceLabel(ctx context.Context, command DeviceLabelCommand) (DeviceLabelCommand, error) {
	ip, err := netip.ParseAddr(strings.TrimSpace(command.IP))
	if err != nil || ip.Zone() != "" {
		return DeviceLabelCommand{}, fault.New(fault.Invalid, "invalid device IP address")
	}
	name := strings.TrimSpace(command.Name)
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) > 64 {
		return DeviceLabelCommand{}, fault.New(fault.Invalid, "device name must not exceed 64 characters")
	}
	for _, c := range name {
		if unicode.IsControl(c) {
			return DeviceLabelCommand{}, fault.New(fault.Invalid, "device name contains control characters")
		}
	}
	command = DeviceLabelCommand{IP: ip.String(), Name: name}
	// Empty names are explicit deletions, also overriding legacy browser labels.
	if err := s.settingsManager.Set(deviceLabelPrefix+command.IP, name); err != nil {
		return DeviceLabelCommand{}, fault.New(fault.Internal, err.Error())
	}
	return command, nil
}
