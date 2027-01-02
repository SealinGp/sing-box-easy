package instance

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestLocalRoles(t *testing.T) {
	cases := []struct{ platform, raw, want string }{
		{"openwrt", `{"inbounds":[{"type":"tun","tag":"tun"},{"type":"direct","listen_port":5333,"override_port":53}],"outbounds":[{"type":"direct","tag":"direct"}],"endpoints":[{"type":"wireguard","tag":"unused"}]}`, "gateway client"},
		{"debian", `{"inbounds":[{"type":"tun"},{"type":"shadowsocks","tag":"relay"}],"outbounds":[{"type":"selector","tag":"group","outbounds":["leaf"]},{"type":"vless","server":"host","tag":"leaf","password":"secret"}]}`, "client relay"},
		{"debian", `{"inbounds":[{"type":"vless","tag":"via"},{"type":"shadowsocks","tag":"local"}],"route":{"rules":[{"inbound":["via"],"outbound":"ss"}],"final":"d"},"outbounds":[{"type":"direct","tag":"d"},{"type":"shadowsocks","tag":"ss"}]}`, "relay exit"},
		{"debian", `{"inbounds":[{"type":"shadowsocks","tag":"via"},{"type":"shadowsocks","tag":"local"}],"route":{"rules":[{"inbound":"via","outbound":"group"}],"final":"d"},"outbounds":[{"type":"selector","tag":"group","outbounds":["wg"]},{"type":"direct","tag":"d"}],"endpoints":[{"type":"wireguard","tag":"wg","private_key":"secret","peers":[{"public_key":"secret"}]}]}`, "tunnel exit"},
		{"debian", `{"inbounds":[{"type":"mixed"}],"route":{"rules":[{"action":"reject"}]},"outbounds":[{"type":"direct","tag":"d"}]}`, ""},
	}
	for _, c := range cases {
		var v Topology
		v.Platform = c.platform
		v.Forwarding = true
		if err := v.analyze([]byte(c.raw)); err != nil {
			t.Fatal(err)
		}
		if strings.Join(v.Roles, " ") != c.want {
			t.Errorf("got %v want %s", v.Roles, c.want)
		}
		data, _ := json.Marshal(v)
		if strings.Contains(string(data), "secret") {
			t.Fatal("sensitive data")
		}
	}
}
