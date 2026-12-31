package nodeshare

import (
	"slices"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

// A transfer can supply client parameters, but cannot configure the receiving
// panel's local files, interfaces, detours or selector memberships.
var protocolFields = map[string]string{
	"shadowsocks": "method password",
	"vmess":       "uuid security alter_id transport",
	"vless":       "uuid flow transport",
	"trojan":      "password transport",
	"anytls":      "password",
	"http":        "username password",
	"socks":       "username password",
	"tuic":        "uuid password congestion_control zero_rtt_handshake heartbeat",
	"hysteria":    "auth auth_str obfs up down up_mbps down_mbps",
	"hysteria2":   "password obfs",
}

func allowedFields(obj map[string]any, names string) bool {
	allowed := strings.Fields(names)
	for field := range obj {
		if !slices.Contains(allowed, field) {
			return false
		}
	}
	return true
}

func allowedObject(node map[string]any, field, names string) bool {
	value, present := node[field]
	if !present {
		return true
	}
	obj, ok := value.(map[string]any)
	return ok && allowedFields(obj, names)
}

func ValidateReceived(nodes []clientprofile.Object, tags []string) error {
	invalid := fault.New(fault.Input, "nodeShare.invalidSelection")
	if len(nodes) == 0 || len(nodes) != len(tags) || len(nodes) > maxNodes {
		return invalid
	}
	expected := make(map[string]bool, len(tags))
	for _, tag := range tags {
		expected[tag] = true
	}
	for _, node := range nodes {
		tag, _ := node["tag"].(string)
		kind, _ := node["type"].(string)
		fields, ok := protocolFields[kind]
		if !ok || tag == "" || !expected[tag] || !allowedFields(node, "tag type server server_port tls "+fields) {
			return invalid
		}
		delete(expected, tag)
		if !allowedObject(node, "tls", "enabled server_name alpn min_version max_version cipher_suites certificate reality utls") {
			return invalid
		}
		tls, _ := node["tls"].(map[string]any)
		if !allowedObject(tls, "reality", "enabled public_key short_id") || !allowedObject(tls, "utls", "enabled fingerprint") {
			return invalid
		}
		if !allowedObject(node, "transport", "type host path method headers idle_timeout ping_timeout max_early_data early_data_header_name service_name permit_without_stream") {
			return invalid
		}
		if kind == "hysteria2" && !allowedObject(node, "obfs", "type password") {
			return invalid
		}
	}
	return nil
}
