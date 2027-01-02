package appupdate

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAPKDetection(t *testing.T) {
	path := filepath.Join(t.TempDir(), "installed")
	if err := os.WriteFile(path, []byte("P:other\nA:x86_64\n\nP:sing-box-easy\nV:1.0.0-r1\nA:aarch64_generic\n\nP:more\nA:arm"), 0600); err != nil {
		t.Fatal(err)
	}
	info, ok := inspectAPK(path)
	name, url := packageAsset("v1.2.3", info)
	if !ok || info.Method != SelfUpdateAPK || info.InstallSupported || name != "sing-box-easy_1.2.3_aarch64_generic.apk" || !strings.HasSuffix(url, "/v1.2.3/"+name) {
		t.Fatalf("%+v %s", info, url)
	}
}
