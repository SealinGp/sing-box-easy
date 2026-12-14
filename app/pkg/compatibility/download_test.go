package compatibility

import (
	"testing"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/core"
)

func TestDownloadCapability(t *testing.T) {
	for version, want := range map[string]bool{
		"1.14.5": true, "v1.14.9": true, "1.14.10": false, "1.14.5+local": false,
		"1.13.12": false, "1.15.0-beta.1": false, "1.14.1-rc.1": false,
	} {
		b := core.Describe(version, "installed")
		if CanEditDownloads(b) {
			t.Fatal("missing fingerprint")
		}
		b.SHA256 = "installed-hash"
		if got := inspect([]byte("{}"), b, core.Build{}).Compatibility.DownloadClients; got != want {
			t.Errorf("%s download editor = %v", version, got)
		}
	}
}
