package singbox

import (
	"os"
	"testing"
)

func TestOpenWrtPID(t *testing.T) {
	read := func(path string) ([]byte, error) {
		args, ok := map[string]string{
			"/proc/52/cmdline": "/bin/sh\x00/etc/rc.common\x00/etc/init.d/sing-box\x00start\x00",
			"/proc/51/cmdline": "/bin/sing-box\x00check\x00-c\x00/config.json\x00",
			"/proc/50/cmdline": "sing-box\x00version\x00",
			"/proc/45/cmdline": "/usr/bin/sing-box\x00-D\x00/etc/sing-box\x00run\x00",
		}[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return []byte(args), nil
	}
	if got := openWrtPID("53 52 51 50 45\n", read); got != "45" {
		t.Fatal(got)
	}
	if got := openWrtPID("53 52 51 50\n", read); got != "" {
		t.Fatal(got)
	}
}
