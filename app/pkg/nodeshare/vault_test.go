package nodeshare

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
)

func newTicket(t *testing.T, v *Vault) Ticket {
	t.Helper()
	nodes := []clientprofile.Object{
		{"tag": "one", "type": "http", "server": "a.test", "server_port": 1080, "password": "private-field"},
		{"tag": "two", "type": "socks", "server": "a.test", "server_port": 1081, "password": "another-field"},
	}
	ticket, err := v.Create(nodes)
	if err != nil {
		t.Fatal(err)
	}
	return ticket
}

func TestPreviewClaimAndReplay(t *testing.T) {
	v := NewVault()
	ticket := newTicket(t, v)
	list, err := v.Preview(ticket.ID)
	raw, _ := json.Marshal(list)
	if err != nil || len(list) != 2 || strings.Contains(string(raw), "password") {
		t.Fatal(list, err)
	}
	var winner string
	type result struct {
		id, sealed string
		err        error
	}
	done := make(chan result, 2)
	for _, id := range []string{"recipient-number-one", "recipient-number-two"} {
		go func() { sealed, err := v.Claim(ticket.ID, id, []string{"two"}); done <- result{id, sealed, err} }()
	}
	for range 2 {
		r := <-done
		if r.err != nil {
			continue
		}
		if winner != "" {
			t.Fatal("share claimed twice")
		}
		winner = r.id
		nodes, err := Open(ticket.ID, ticket.Key, r.sealed)
		if err != nil || len(nodes) != 1 || nodes[0]["tag"] != "two" || nodes[0]["password"] != "another-field" {
			t.Fatal("incorrect selection", err)
		}
		if _, err := Open(ticket.ID+"other", ticket.Key, r.sealed); err == nil {
			t.Fatal("changed id accepted")
		}
		if _, err := Open(ticket.ID, b64.EncodeToString(randomBytes(32)), r.sealed); err == nil {
			t.Fatal("incorrect key accepted")
		}
		replay, err := v.Claim(ticket.ID, winner, []string{"two"})
		if replay != r.sealed || err != nil {
			t.Fatal("retry failed", err)
		}
	}
	if winner == "" {
		t.Fatal("no successful claim")
	}
	if _, err := v.Preview(ticket.ID); err == nil {
		t.Fatal("claimed share visible")
	}
	if _, err := v.Claim(ticket.ID, winner, []string{"one"}); err == nil {
		t.Fatal("changed selection accepted")
	}
}

func TestRevocationExpiryAndInvalidSelection(t *testing.T) {
	v := NewVault()
	now := time.Now()
	v.now = func() time.Time { return now }
	ticket := newTicket(t, v)
	for _, tags := range [][]string{{"missing"}, {"one", "one"}, nil} {
		if _, err := v.Claim(ticket.ID, "recipient-number-one", tags); err == nil {
			t.Fatal(tags)
		}
	}
	if err := v.Revoke(ticket.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := v.Claim(ticket.ID, "recipient-number-one", []string{"one"}); err == nil {
		t.Fatal("revoked share redeemed")
	}
	ticket = newTicket(t, v)
	now = ticket.ExpiresAt
	if _, err := v.Preview(ticket.ID); err == nil {
		t.Fatal("expired share visible")
	}
}

func TestValidateReceivedRejectsUnselectedOrLocalSettings(t *testing.T) {
	valid := clientprofile.Object{"type": "vmess", "tag": "relay", "server": "relay.test", "server_port": 443, "uuid": "demo", "transport": map[string]any{"type": "ws", "path": "/edge"}}
	if err := ValidateReceived([]clientprofile.Object{valid}, []string{"relay"}); err != nil {
		t.Fatal(err)
	}
	if err := ValidateReceived([]clientprofile.Object{valid}, []string{"different"}); err == nil {
		t.Fatal("unexpected tag accepted")
	}
	for _, field := range []clientprofile.Object{
		{"type": "direct"}, {"detour": "private"}, {"tls": map[string]any{"certificate_path": "/private/file"}},
		{"tls": map[string]any{"reality": map[string]any{"private_key": "server-only"}}},
	} {
		node := make(clientprofile.Object)
		for k, v := range valid {
			node[k] = v
		}
		for k, v := range field {
			node[k] = v
		}
		if err := ValidateReceived([]clientprofile.Object{node}, []string{"relay"}); err == nil {
			t.Fatal("unexpected options accepted")
		}
	}
}
