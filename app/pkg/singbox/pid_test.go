package singbox

import (
	"os"
	"testing"
)

func TestLinuxServicePID(t *testing.T) {
	read := func(path string) ([]byte, error) {
		args, ok := map[string]string{
			"/proc/52/cmdline": "/bin/sh\x00/etc/rc.common\x00/etc/init.d/sing-box\x00start\x00",
			"/proc/51/cmdline": "/bin/sing-box\x00check\x00-c\x00/config.json\x00",
			"/proc/50/cmdline": "sing-box\x00version\x00",
			"/proc/49/cmdline": "sing-box\x00-c\x00run\x00check\x00",
			"/proc/48/cmdline": "sing-box\x00check\x00--config\x00run\x00",
			"/proc/47/cmdline": "sing-box\x00--disable-color\x00--config-directory=/etc/sing-box\x00run\x00",
			"/proc/46/cmdline": "sing-box\x00run\x00-c\x00/config.json\x00",
			"/proc/45/cmdline": "/usr/bin/sing-box\x00-D\x00/etc/sing-box\x00run\x00",
		}[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return []byte(args), nil
	}
	for _, tt := range []struct{ name, output, want string }{
		{"pidof", "53 52 51 50 45\n", "45"},
		{"pgrep", "50\n51\n46\n", "46"},
		{"service first", "46 51", "46"},
		{"no service", "53 52 51 50\n", ""},
		{"run is a path", "49 48\n", ""},
		{"inline flags", "49 48 47\n", "47"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := linuxServicePID(tt.output, read); got != tt.want {
				t.Fatalf("got PID %q, want %q", got, tt.want)
			}
		})
	}
}
