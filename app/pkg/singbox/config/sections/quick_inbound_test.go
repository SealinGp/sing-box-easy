package sections

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
)

func TestQuickCredentialsCanBeExported(t *testing.T) {
	for _, kind := range []string{"shadowsocks", "vmess", "http", "socks"} {
		fields, err := quickCredentials(kind)
		if err != nil {
			t.Fatal(err)
		}
		fields["type"], fields["tag"], fields["listen_port"] = kind, "quick", 38000
		data, _ := json.Marshal(fields)
		var inbound clientprofile.Object
		if err := json.Unmarshal(data, &inbound); err != nil {
			t.Fatal(err)
		}
		profile, err := clientprofile.Generate(clientprofile.Request{Inbound: inbound, Server: "relay.example.test"})
		if err != nil || profile.Node["type"] != kind {
			t.Fatal(kind, err)
		}
		if _, _, err := bindInbound(context.Background(), data); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := quickCredentials("tun"); err == nil {
		t.Fatal("invalid quick protocol accepted")
	}
}
