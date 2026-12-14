package compatibility

import (
	"regexp"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox"
)

const tailSize = 300

var ansi = regexp.MustCompile("\x1b?\\[[0-9;]*m")
var timestamp = regexp.MustCompile(`(?:\d{4}-\d\d-\d\d[T ]|(?:\w{3} )?\w{3} +\d{1,2} )\d\d:\d\d:\d\d(?:\.\d+)?(?: \d{4})?`)
var pid = regexp.MustCompile(`\bsing-box\[(\d+)\]`)
var buildLine = regexp.MustCompile(`\bsing-box version (v?\d+\.\d+\.\d+[a-zA-Z0-9.+-]*)\b`)
var level = regexp.MustCompile(`\b(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\b`)

type Events struct {
	Version string `json:"version"`
	Count   int    `json:"count"`
	First   string `json:"first,omitempty"`
	Last    string `json:"last,omitempty"`
}
type LogReview struct {
	Source string              `json:"source"`
	Lines  int                 `json:"lines"`
	Events map[string][]Events `json:"events"`
}

// Only accept the sing-box tail. A warning can predate the running build
// and the current revision. The version in "deprecated in" is a milestone,
// never the producer. Do not expose arbitrary log content or credentials.
func reviewLogs(chunk singbox.LogChunk) LogReview {
	result := LogReview{Source: chunk.Source, Events: map[string][]Events{}}
	if chunk.Source != singbox.LogSourceFile && chunk.Source != singbox.LogSourceJournald && chunk.Source != singbox.LogSourceSyslog {
		return result
	}
	lines := chunk.Lines
	if len(lines) > tailSize {
		lines = lines[len(lines)-tailSize:]
	}
	result.Lines = len(lines)
	versions := map[string]string{}
	for _, raw := range lines {
		line := ansi.ReplaceAllString(raw, "")
		version := "unknown"
		if process := pid.FindString(line); process != "" {
			if match := buildLine.FindStringSubmatch(line); match != nil {
				versions[process] = match[1]
			}
			if known := versions[process]; known != "" {
				version = known
			}
		}
		switch level.FindString(line) {
		case "WARN", "ERROR", "FATAL":
		default:
			continue
		}
		lower := strings.ToLower(line)
		id := ""
		for _, item := range catalog {
			if item.Marker != "" && strings.Contains(lower, strings.ToLower(item.Marker)) {
				id = item.ID
				break
			}
		}
		if id == "" {
			if !strings.Contains(lower, "deprecat") && !strings.Contains(lower, "migration") && !strings.Contains(lower, "will be removed") {
				continue
			}
			id = "unclassified"
		}
		groups := result.Events[id]
		i := 0
		for i < len(groups) && groups[i].Version != version {
			i++
		}
		if i == len(groups) {
			groups = append(groups, Events{Version: version})
		}
		event := &groups[i]
		event.Count++
		if stamp := timestamp.FindString(line); stamp != "" {
			if event.First == "" {
				event.First = stamp
			}
			event.Last = stamp
		}
		result.Events[id] = groups
	}
	return result
}
