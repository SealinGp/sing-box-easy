package outbounds

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/nodegroup"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

type endpointCore struct{}

func (endpointCore) Version(context.Context) (core.CoreVersion, error) {
	return core.CoreVersion{Major: 1, Minor: 12, Patch: 12, Raw: "1.12.12"}, nil
}
func (endpointCore) Validate(context.Context, string) error { return nil }
func endpointService(t *testing.T, raw string) *Service {
	p := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(p, []byte(raw), 0600); err != nil {
		t.Fatal(err)
	}
	return New(config.NewManagerWithCore(p, endpointCore{}), nil)
}
func TestEndpointCRUD(t *testing.T) {
	s := endpointService(t, `{"future":{"keep":1},"outbounds":[{"type":"direct","tag":"direct"}]}`)
	ctx := context.Background()
	for _, typ := range []string{"wireguard", "tailscale"} {
		a := []byte(`{"type":"` + typ + `","tag":"ep","private_key":"secret","future":7}`)
		if _, err := s.SaveEndpoint(ctx, "", a); err != nil {
			t.Fatal(err)
		}
		if _, err := s.SaveEndpoint(ctx, "", a); err == nil {
			t.Fatal("duplicate accepted")
		}
		b, err := s.Endpoint("ep")
		if err != nil || !strings.Contains(string(b), "secret") {
			t.Fatalf("%v, %s", err, b)
		}
		if _, err := s.SaveEndpoint(ctx, "ep", []byte(strings.Replace(string(a), `"ep"`, `"vpn"`, 1))); err != nil {
			t.Fatal(err)
		}
		if _, err := s.SaveEndpoint(ctx, "vpn", nil); err != nil {
			t.Fatal(err)
		}
		raw, ok, _ := s.configManager.GetConfigSection("future")
		if !ok || !strings.Contains(string(raw), "keep") {
			t.Fatal("lost sibling")
		}
	}
}
func TestReferencedEndpoint(t *testing.T) {
	s := endpointService(t, `{"inbounds":[],"route":{"rules":[{"inbound":["wg"],"outbound":"direct"}]},"outbounds":[{"type":"direct","tag":"direct"},{"type":"selector","tag":"group","outbounds":["wg"]}],"endpoints":[{"type":"wireguard","tag":"wg","address":"10.1.2.3/24","private_key":"secret","peers":[{"public_key":"secret"}]}]}`)
	list, err := s.ListEndpoints()
	if err != nil || len(list) != 1 || len(list[0].References) != 2 || list[0].Peers != 1 {
		t.Fatalf("%+v, %v", list, err)
	}
	encoded, _ := json.Marshal(list)
	if strings.Contains(string(encoded), "secret") {
		t.Fatal("summary leaked key")
	}
	for _, change := range [][]byte{nil, []byte(`{"type":"wireguard","tag":"test"}`), []byte(`{"type":"wireguard","tag":"wg","detour":"group"}`)} {
		if _, err := s.SaveEndpoint(context.Background(), "wg", change); err == nil {
			t.Fatal("accepted broken references")
		}
	}
}
func TestEndpointPendingCycle(t *testing.T) {
	raw := []byte(`{"endpoints":[{"type":"wireguard","tag":"wg","detour":"up"}],"outbounds":[{"tag":"up","type":"selector","outbounds":["parent"]}]}`)
	if checkEndpointGraph(raw, map[string][]string{"child": {"wg"}, "parent": {"child"}}) == nil {
		t.Fatal("missed indirect cycle")
	}
	if checkEndpointGraph(raw, map[string][]string{"wg": nil}) == nil {
		t.Fatal("missed collision")
	}
}
func TestManualEndpointDuringRebuild(t *testing.T) {
	s := endpointService(t, `{"endpoints":[{"type":"future","tag":"vpn","next":88}],"outbounds":[{"type":"direct","tag":"direct"}]}`)
	err := s.configManager.UpdateOutboundsConfig(context.Background(), func(c *config.SingBoxConfig) error {
		if len(nodegroup.EndpointTags(c.Outbounds)) != 0 {
			t.Fatal("endpoint leaked to filters")
		}
		c.Outbounds = nodegroup.BuildGroupOutbounds(c.Outbounds, nil, []nodegroup.GroupSpec{{Name: "parent", ExtraTags: []string{"child"}}, {Name: "child", ExtraTags: []string{"vpn", "vpn"}}}, c.EndpointTags...)
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	list, err := s.ListEndpoints()
	if err != nil || len(list) != 1 || len(list[0].References) != 1 || list[0].References[0].Owner.Tag != "child" {
		t.Fatalf("%v %v", list, err)
	}
}
