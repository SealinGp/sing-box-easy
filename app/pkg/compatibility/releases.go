package compatibility

import (
	_ "embed"
	"encoding/json"
	"strings"
)

// Release records observable decoder behavior. The SHA-256 archive pins in
// releases.json are consumed only by the isolated fixture runner.
type Release struct {
	Version       string `json:"version"`
	Boundary      bool   `json:"boundary"`
	Advisory      bool   `json:"advisory"`
	NumericDelay  bool   `json:"numericDelay"`
	DurationDelay bool   `json:"durationDelay"`
	DirectAction  bool   `json:"directAction"`
	RejectMissing bool   `json:"rejectMissing"`
}

//go:embed releases.json
var releaseJSON []byte

var releases = func() []Release {
	var entries []Release
	if err := json.Unmarshal(releaseJSON, &entries); err != nil {
		panic(err)
	}
	return entries
}()

func Reviewed(version string) (Release, bool) {
	for _, entry := range releases {
		if entry.Version == strings.TrimPrefix(version, "v") {
			return entry, true
		}
	}
	return Release{}, false
}

func FixtureVersions(full, advisory bool) []string {
	var versions []string
	for _, entry := range releases {
		if (full || entry.Boundary) && (advisory || !entry.Advisory) {
			versions = append(versions, entry.Version)
		}
	}
	return versions
}
