package outbounds

import (
	"context"
	"os"
	"slices"
	"strings"
	"testing"
)

const renameDocument = `{
 "endpoints":[{"tag":"wg","type":"wireguard"}],
 "outbounds":[
  {"tag":"direct","type":"direct"},
  {"tag":"node","type":"trojan","server":"192.0.2.1","server_port":443,"password":"p"},
  {"tag":"airport 0011 | sub_1","type":"trojan","server":"192.0.2.2","server_port":443,"password":"p"},
  {"tag":"pick","type":"selector","outbounds":["node","direct"],"default":"node"}],
 "dns":{"servers":[{"tag":"d","type":"udp","server":"192.0.2.53","detour":"node"}]},
 "route":{"final":"node","rules":[{"domain":["node"],"outbound":"node"}],"future":7}}`

func TestUpdateOutboundRenamesReferences(t *testing.T) {
	m, checks, path := newManager(t, renameDocument)
	body := `{"tag":"tokyo","type":"trojan","server":"192.0.2.9","server_port":443,"password":"p"}`
	if _, err := New(m, nil).UpdateOutbound(context.Background(), []byte(body), "node"); err != nil {
		t.Fatal(err)
	}
	if checks.validations != 1 {
		t.Errorf("validations = %d, want one transaction", checks.validations)
	}
	if got := outboundTags(t, m); !slices.Equal(got, []string{"direct", "tokyo", "airport 0011 | sub_1", "pick"}) {
		t.Errorf("tags = %v", got)
	}
	if got := members(t, m, "pick"); !slices.Equal(got, []string{"tokyo", "direct"}) {
		t.Errorf("members = %v", got)
	}
	raw, _ := os.ReadFile(path)
	saved := strings.Join(strings.Fields(string(raw)), "")
	for _, want := range []string{`"final":"tokyo"`, `"detour":"tokyo"`, `"default":"tokyo"`, `"outbound":"tokyo"`, `"domain":["node"]`, `"server":"192.0.2.9"`, `"future":7`} {
		if !strings.Contains(saved, want) {
			t.Errorf("missing %s in %s", want, saved)
		}
	}
}

func TestUpdateOutboundRefusesUnsafeRenames(t *testing.T) {
	for _, tc := range []struct{ name, from, to, want string }{
		{"taken", "node", "direct", "already exists"},
		{"endpoint", "node", "wg", "already exists"},
		{"reserved", "node", "x | y", "reserved"},
		{"slash", "node", "a/b", "must not contain"},
		{"spaces", "node", " x", "spaces"},
		{"subscription", "airport 0011 | sub_1", "mine", "subscription"},
	} {
		m, _, path := newManager(t, renameDocument)
		body := `{"tag":"` + tc.to + `","type":"direct"}`
		_, err := New(m, nil).UpdateOutbound(context.Background(), []byte(body), tc.from)
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%s: err = %v", tc.name, err)
		}
		if raw, _ := os.ReadFile(path); string(raw) != renameDocument {
			t.Errorf("%s: a refused rename changed the config", tc.name)
		}
	}
}
