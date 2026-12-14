package subscription

import (
	"bytes"
	"context"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
	"github.com/SealinGp/sing-box-easy/app/pkg/subscription/internal/feed/node"
	"os"
	"strings"
	"testing"
)

func TestSubscriptionUnsafeDeletion(t *testing.T) {
	for _, tc := range []struct{ from, to, reason string }{
		{`"route":{"final":"manual"},`, "", "implicit default"},
		{`"type":"socks"`, `"type":"future-protocol"`, "unrecognized"},
		{`"final":"manual"`, `"final":"node | sub_1"`, "final"},
	} {
		manager, path, restarter := deletionManager(t)
		raw, _ := os.ReadFile(path)
		raw = bytes.Replace(raw, []byte(tc.from), []byte(tc.to), 1)
		if err := os.WriteFile(path, raw, 0600); err != nil {
			t.Fatal(err)
		}
		if err := manager.Delete("sub_1"); err == nil || !strings.Contains(err.Error(), tc.reason) {
			t.Fatalf("expected %s, got %v", tc.reason, err)
		}
		after, _ := os.ReadFile(path)
		if !bytes.Equal(raw, after) || restarter.calls != 0 || manager.checkActive("sub_1") != nil {
			t.Fatal("unsafe removal changed state")
		}
	}
}

func TestProviderRenameIdentity(t *testing.T) {
	old := minted("Old", "relay", 443)
	for _, ambiguous := range []bool{false, true} {
		cfg := &config.SingBoxConfig{}
		cfg.Outbounds = []config.Outbound{ob(old, "relay", 443), ob("manual", "relay", 443)}
		if ambiguous {
			cfg.Outbounds = append(cfg.Outbounds, ob(minted("Copy", "relay", 443), "relay", 443))
		}
		d, a, u := (&Service{}).diffNodes(cfg, &Subscription{ID: testSubID}, []*node.SubNode{sn("New", "relay", 443)})
		a, err := reconcileNames(cfg.Outbounds, testSubID, d, a, u)
		if ambiguous {
			if err == nil {
				t.Fatal("ambiguous rename accepted")
			}
			continue
		}
		if err != nil || len(a)+len(d) != 0 || len(u) != 1 || u[old].Tag != minted("New", "relay", 443) {
			t.Fatal(err, a, d, u)
		}
	}
}

func TestRenameReconcilesRawConsumers(t *testing.T) {
	s, path, restarter := deletionManager(t)
	raw, _ := os.ReadFile(path)
	raw = bytes.Replace(raw, []byte(`"route":{"final":"manual"}`), []byte(`"route":{"rules":[{"outbound":"node | sub_1"}]},"http_clients":[{"tag":"client","detour":"node | sub_1"}]`), 1)
	raw = bytes.Replace(raw, []byte(`"dns":{`), []byte(`"dns":{"servers":[{"type":"https","tag":"remote","detour":"node | sub_1"}],`), 1)
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	err := outbounds.NewReconciler(s.configManager, nil).Apply(context.Background(), "sub_1", func(c *config.SingBoxConfig) outbounds.Changes {
		n := c.Outbounds[0]
		old := n.Tag
		n.Tag = "new | sub_1"
		return outbounds.Changes{Update: map[string]config.Outbound{old: n}}
	})
	if err != nil {
		t.Fatal(err)
	}
	after, _ := os.ReadFile(path)
	if bytes.Count(after, []byte(`"new | sub_1"`)) != 7 || bytes.Contains(after, []byte(`"node | sub_1"`)) || !bytes.Contains(after, []byte("node | sub_10")) || restarter.calls != 0 {
		t.Fatalf("bad rewrite %s", after)
	}
}
