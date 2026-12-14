package core

import (
	"regexp"
	"strings"
)

var dnsLogID = regexp.MustCompile(`\[([0-9]+)\s+[^\]]+\]\s+dns:\s+`)
var logColor = regexp.MustCompile(`\x1b\[[0-9;]*m`)

// DNSLogID identifies related core log messages, never a Clash connection.
// Some log sources omit the ID, and colored prefixes can split its digits.
func DNSLogID(line string) string {
	if m := dnsLogID.FindStringSubmatch(PlainLog(line)); m != nil {
		return m[1]
	}
	return ""
}

func PlainLog(line string) string {
	if !strings.ContainsRune(line, '\x1b') {
		return line
	}
	return logColor.ReplaceAllString(line, "")
}
