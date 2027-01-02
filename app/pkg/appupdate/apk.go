package appupdate

import (
	"os"
	"regexp"
	"strings"
)

const SelfUpdateAPK SelfUpdateMethod = "apk"

var packageArch = regexp.MustCompile(`^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$`)

// OpenWrt's installed A: field carries the full target (aarch64_generic,
// for example). apk --print-arch can report only the CPU family.
func inspectAPK(path string) (SelfUpdateInfo, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return SelfUpdateInfo{}, false
	}
	for _, record := range strings.Split(string(data), "\n\n") {
		var name, arch string
		for _, line := range strings.Split(record, "\n") {
			key, value, _ := strings.Cut(line, ":")
			switch key {
			case "P":
				name = value
			case "A":
				arch = value
			}
		}
		if name == opkgPackageName {
			if !packageArch.MatchString(arch) {
				arch = ""
			}
			return SelfUpdateInfo{Method: SelfUpdateAPK, Architecture: arch}, true
		}
	}
	return SelfUpdateInfo{}, false
}

func packageAsset(tag string, info SelfUpdateInfo) (string, string) {
	name := IpkAssetName(tag, info.Architecture)
	if info.Method == SelfUpdateAPK {
		name = strings.TrimSuffix(name, ".ipk") + ".apk"
	}
	return name, releaseDownloadBase + "/" + tag + "/" + name
}
