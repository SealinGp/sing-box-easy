package sections

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net"
	"strconv"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/google/uuid"
)

type QuickInboundResult struct {
	Tag  string `json:"tag"`
	Type string `json:"type"`
	Port int    `json:"listen_port"`
}

func quickCredentials(kind string) (map[string]any, error) {
	key := make([]byte, 32)
	rand.Read(key)
	password := base64.StdEncoding.EncodeToString(key)
	switch kind {
	case "shadowsocks":
		return map[string]any{"method": "2022-blake3-aes-256-gcm", "password": password}, nil
	case "vmess":
		return map[string]any{"users": []map[string]string{{"name": "relay", "uuid": uuid.NewString()}}}, nil
	case "http", "socks":
		return map[string]any{"users": []map[string]string{{"username": "relay", "password": password}}}, nil
	default:
		return nil, fault.New(fault.Input, "nodeShare.unsupported")
	}
}

// Reserve the candidate until the panel's validated config write finishes.
// The operating system cannot reserve it across a later manual core start.
func reserveQuickPort(used map[int]bool, udp bool) (int, func(), error) {
	for range 64 {
		n, err := rand.Int(rand.Reader, big.NewInt(65536-20000))
		if err != nil {
			return 0, nil, err
		}
		port := 20000 + int(n.Int64())
		if used[port] {
			continue
		}
		tcp, err := net.Listen("tcp4", net.JoinHostPort("0.0.0.0", strconv.Itoa(port)))
		if err != nil {
			continue
		}
		if !udp {
			return port, func() { tcp.Close() }, nil
		}
		packet, err := net.ListenPacket("udp4", net.JoinHostPort("0.0.0.0", strconv.Itoa(port)))
		if err != nil {
			tcp.Close()
			continue
		}
		return port, func() { tcp.Close(); packet.Close() }, nil
	}
	return 0, nil, fault.New(fault.Unavailable, "nodeShare.noPort")
}

func (h *Service) QuickInbound(ctx context.Context, kind string) (QuickInboundResult, error) {
	var result QuickInboundResult
	fields, err := quickCredentials(kind)
	if err != nil {
		return result, err
	}
	var release func()
	defer func() {
		if release != nil {
			release()
		}
	}()
	err = h.updateRawArraySection(ctx, "inbounds", func(items []json.RawMessage) ([]json.RawMessage, error) {
		used := map[int]bool{}
		tags := map[string]bool{}
		for _, raw := range items {
			var item struct {
				Tag  string `json:"tag"`
				Port int    `json:"listen_port"`
			}
			if err := json.Unmarshal(raw, &item); err != nil {
				return nil, err
			}
			used[item.Port] = true
			tags[item.Tag] = true
		}
		port, closePort, err := reserveQuickPort(used, kind == "shadowsocks" || kind == "socks")
		if err != nil {
			return nil, err
		}
		release = closePort
		tag := kind + "-" + strconv.Itoa(port)
		for tags[tag] {
			tag = kind + "-" + uuid.NewString()[:8]
		}
		result = QuickInboundResult{tag, kind, port}
		fields["tag"], fields["type"], fields["listen"], fields["listen_port"] = tag, kind, "0.0.0.0", port
		raw, err := json.Marshal(fields)
		return append(items, raw), err
	})
	return result, err
}
