package keygen

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Pair printed by `sing-box generate reality-keypair` (1.14.0), used only here.
const (
	corePrivate = "8HGlPzgcdhgqTXTM5hRqFuVq0y7jNBKV6wD9wJGi8WU"
	corePublic  = "Jd7LA3f2ObN1RsZI_vtdnBrwk5lvpv0dmTrimfJA5RE"
)

func TestRealityMatchesCore(t *testing.T) {
	pair, err := Reality(corePrivate)
	if err != nil || pair.PublicKey != corePublic || pair.PrivateKey != corePrivate {
		t.Fatalf("pair = %+v, err = %v", pair, err)
	}
	created, err := Reality("")
	if err != nil {
		t.Fatal(err)
	}
	if again, err := Reality(created.PrivateKey); err != nil || again != created {
		t.Fatalf("round trip = %+v, %v", again, err)
	}
	for _, bad := range []string{"short", "not base64!", strings.Repeat("A", 90)} {
		if _, err := Reality(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestSelfSignedVerifiesWhenPinned(t *testing.T) {
	for _, name := range []string{"example.com", "192.0.2.1"} {
		made, err := SelfSigned(name)
		if err != nil {
			t.Fatal(err)
		}
		certificate := []byte(strings.Join(made.Certificate, "\n"))
		pair, err := tls.X509KeyPair(certificate, []byte(strings.Join(made.Key, "\n")))
		if err != nil {
			t.Fatal(err)
		}
		leaf, err := x509.ParseCertificate(pair.Certificate[0])
		if err != nil {
			t.Fatal(err)
		}
		roots := x509.NewCertPool()
		roots.AppendCertsFromPEM(certificate)
		if _, err := leaf.Verify(x509.VerifyOptions{DNSName: name, Roots: roots}); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, bad := range []string{"", "a b", "a/b", "例子.com"} {
		if _, err := SelfSigned(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestInstalledCoreAcceptsGeneratedMaterial(t *testing.T) {
	binary, err := exec.LookPath("sing-box")
	if err != nil {
		t.Skip("sing-box is not installed")
	}
	pair, _ := Reality("")
	certificate, err := SelfSigned("example.com")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(map[string]any{"inbounds": []any{
		map[string]any{"type": "vless", "tag": "reality", "listen": "127.0.0.1", "listen_port": 24443,
			"users": []any{map[string]any{"uuid": "bf000d23-0752-40b4-affe-68f7707a9661", "flow": "xtls-rprx-vision"}},
			"tls": map[string]any{"enabled": true, "server_name": "www.example.com", "reality": map[string]any{
				"enabled": true, "handshake": map[string]any{"server": "www.example.com", "server_port": 443},
				"private_key": pair.PrivateKey, "short_id": []string{"0123456789abcdef"}}}},
		map[string]any{"type": "hysteria2", "tag": "hy2", "listen": "127.0.0.1", "listen_port": 24444,
			"users": []any{map[string]any{"password": "test"}},
			"tls":   map[string]any{"enabled": true, "alpn": []string{"h3"}, "certificate": certificate.Certificate, "key": certificate.Key}},
	}})
	path := filepath.Join(t.TempDir(), "config.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	if out, err := exec.Command(binary, "check", "-c", path).CombinedOutput(); err != nil {
		t.Fatalf("%s", out)
	}
}
