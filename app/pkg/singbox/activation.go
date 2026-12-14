package singbox

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

// The process backend can discover a different instance by name. Never
// restart it for a managed change without matching its config and executable.
func (c *Controller) MatchesProcess(pid int) bool {
	if pid <= 0 {
		return false
	}
	executable, err := exec.LookPath(c.singBoxPath)
	if err != nil {
		return false
	}
	configPath, err := filepath.Abs(c.configManager.GetConfigPath())
	if err != nil {
		return false
	}
	if runtime.GOOS == "linux" {
		base := filepath.Join("/proc", strconv.Itoa(pid))
		active, err := os.Stat(filepath.Join(base, "exe"))
		installed, statErr := os.Stat(executable)
		if err != nil || statErr != nil || !os.SameFile(active, installed) {
			return false
		}
		raw, err := os.ReadFile(filepath.Join(base, "cmdline"))
		if err != nil {
			return false
		}
		cwd, _ := os.Readlink(filepath.Join(base, "cwd"))
		return matchesConfig(strings.Split(string(raw), "\x00"), configPath, cwd)
	}
	output, err := exec.Command("ps", "-p", strconv.Itoa(pid), "-o", "command=").Output()
	args := strings.Fields(string(output))
	if err != nil || len(args) == 0 || args[0] != c.singBoxPath && args[0] != executable {
		return false
	}
	return matchesConfig(args, configPath, "")
}

// The migration validates one document. Refuse to restart a process using
// a merged configuration that the panel could not validate or restore.
func matchesConfig(args []string, path, cwd string) bool {
	matched := false
	for i := 1; i < len(args); i++ {
		flag, value, inline := strings.Cut(args[i], "=")
		switch flag {
		case "-c", "--config", "-C", "--config-directory":
		default:
			continue
		}
		if matched {
			return false
		}
		if !inline {
			i++
			if i >= len(args) {
				return false
			}
			value = args[i]
		}
		if value == "" {
			return false
		}
		if !filepath.IsAbs(value) {
			if cwd == "" {
				return false
			}
			value = filepath.Join(cwd, value)
		}
		value = filepath.Clean(value)
		if flag == "-c" || flag == "--config" {
			if value != path {
				return false
			}
			matched = true
			continue
		}
		if value != filepath.Dir(path) {
			return false
		}
		files, err := os.ReadDir(value)
		if err != nil {
			return false
		}
		for _, f := range files {
			if f.IsDir() || !strings.HasSuffix(f.Name(), ".json") {
				continue
			}
			if filepath.Join(value, f.Name()) != path {
				return false
			}
			matched = true
		}
		if !matched {
			return false
		}
	}
	return matched
}
