package openwrtnet

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"os/exec"
	"strconv"
	"strings"
)

// Select the same instance as the takeover manager, including on multi-instance routers.
func dnsmasqInstance(ctx context.Context) (string, string, error) {
	out, err := exec.CommandContext(ctx, "uci", "-X", "show", dnsSection).Output()
	if err != nil {
		return "", "", fmt.Errorf("read dnsmasq instance: %w", err)
	}
	lines := strings.Split(strings.TrimSpace(string(out)), "\n")
	section, kind, _ := strings.Cut(lines[0], "=")
	if !strings.HasPrefix(section, "dhcp.") || kind != "dnsmasq" {
		return "", "", fmt.Errorf("unexpected dnsmasq instance")
	}
	port := "53"
	for _, line := range lines[1:] {
		if value, ok := strings.CutPrefix(line, section+".port="); ok {
			port = strings.Trim(value, "'")
		}
	}
	return strings.TrimPrefix(section, "dhcp."), port, nil
}

func LocalDNSAddress(ctx context.Context) (string, error) {
	_, port, err := dnsmasqInstance(ctx)
	if err != nil {
		return "", err
	}
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		return "", fmt.Errorf("invalid or disabled dnsmasq port %q", port)
	}
	return net.JoinHostPort("127.0.0.1", port), nil
}

func FlushDNSMasq(ctx context.Context) error {
	instance, _, err := dnsmasqInstance(ctx)
	if err != nil {
		return err
	}
	body, err := json.Marshal(map[string]any{"name": "dnsmasq", "instance": instance, "signal": 1})
	if err != nil {
		return err
	}
	out, err := exec.CommandContext(ctx, "ubus", "call", "service", "signal", string(body)).CombinedOutput()
	if err != nil {
		return fmt.Errorf("signal dnsmasq: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}
