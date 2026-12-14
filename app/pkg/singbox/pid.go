package singbox

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/platform/sysinfo"
)

// Signal flags passed to the `kill` command when terminating a sing-box
// process that this application does not own.
const (
	signalTerm = "-TERM" // graceful shutdown
	signalKill = "-KILL" // force kill
)

// Timing for waiting on a process to actually exit after a stop signal.
const (
	stopGracePeriod  = 5 * time.Second
	stopPollInterval = 100 * time.Millisecond
)

// Timing for confirming a process actually appeared after a start request.
// An init system returning 0 only means it accepted the request, not that
// the service is up.
const (
	startGracePeriod  = 3 * time.Second
	startPollInterval = 100 * time.Millisecond
)

// lookupPID uses BusyBox pidof on OpenWrt. Other hosts prefer pgrep.
func lookupPID(systemType sysinfo.SystemType) (string, error) {
	var output []byte
	var err error
	if systemType != sysinfo.SystemOpenWRT {
		output, err = exec.Command("pgrep", "-x", "sing-box").Output()
	}
	if err != nil || len(output) == 0 {
		output, err = exec.Command("pidof", "sing-box").Output()
		if err != nil {
			return "", nil
		}
	}
	if runtime.GOOS == "linux" {
		return linuxServicePID(string(output), os.ReadFile), nil
	}
	// Hosts without Linux procfs retain their existing name-based lookup.
	if pids := strings.Fields(string(output)); len(pids) > 0 {
		return pids[0], nil
	}
	return "", nil
}

// Both lookup tools can return check/version processes, in either order.
// BusyBox can also list a transient init script. Verify each candidate before
// using its PID for service status, launch correlation or signals.
func linuxServicePID(output string, read func(string) ([]byte, error)) string {
	for _, pid := range strings.Fields(output) {
		if n, err := strconv.Atoi(pid); err != nil || n <= 0 {
			continue
		}
		cmdline, err := read(filepath.Join("/proc", pid, "cmdline"))
		if err != nil {
			continue
		}
		args := strings.Split(string(cmdline), "\x00")
		if filepath.Base(args[0]) == "sing-box" && isRunCommand(args[1:]) {
			return pid
		}
	}
	return ""
}

// Global path flags can precede the subcommand. A path named "run" must
// never turn a validator (e.g. sing-box -c run check) into the service.
func isRunCommand(args []string) bool {
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "-c", "--config", "-C", "--config-directory", "-D", "--directory":
			i++
		case "run":
			return true
		default:
			// Boolean flags and inline values such as --config=file consume
			// no further argument. The first positional argument is the command.
			if !strings.HasPrefix(args[i], "-") {
				return false
			}
		}
	}
	return false
}

// lookupRunningPID resolves both the running state and the numeric PID in one
// pass, shared by the non-systemd backends.
func lookupRunningPID(systemType sysinfo.SystemType) (bool, int, error) {
	pidStr, err := lookupPID(systemType)
	if err != nil {
		return false, 0, fmt.Errorf("failed to check service status: %w", err)
	}
	if pidStr == "" {
		return false, 0, nil
	}
	pid, _ := strconv.Atoi(pidStr)
	return true, pid, nil
}

// signalRunningPID looks up the running sing-box PID and sends it the given
// signal via the `kill` command. It is used to control processes this
// application does not own. A nil error is returned when no process is
// running.
func signalRunningPID(systemType sysinfo.SystemType, sig string) error {
	pid, err := lookupPID(systemType)
	if err != nil {
		return fmt.Errorf("failed to get service PID: %w", err)
	}
	if pid == "" {
		return nil
	}

	// Validate pid is a positive integer before passing it to exec.
	// pid originates from `pgrep`/`pidof` output, which is normally safe,
	// but never trust an external string flowing into an exec argument list.
	pidNum, err := strconv.Atoi(pid)
	if err != nil || pidNum <= 0 {
		return fmt.Errorf("invalid pid from process lookup: %q", pid)
	}

	if err := exec.Command("kill", sig, strconv.Itoa(pidNum)).Run(); err != nil {
		return fmt.Errorf("failed to send %s to pid %d: %w", sig, pidNum, err)
	}
	return nil
}

// waitForServiceStart polls check until it reports the service running, the
// check itself fails, or the timeout elapses. It is the start-side
// counterpart to waitForPIDExit.
//
// The probe is injected rather than hardcoded to lookupPID so backends can
// supply their own notion of "running" and tests can drive it without
// touching the process table.
func waitForServiceStart(check func() (bool, int, error), timeout, interval time.Duration) error {
	deadline := time.Now().Add(timeout)
	for {
		running, _, err := check()
		if err != nil {
			return err
		}
		if running {
			return nil
		}
		if !time.Now().Before(deadline) {
			return fmt.Errorf("service did not start within %s", timeout)
		}
		time.Sleep(interval)
	}
}

// waitForPIDExit polls the process table until sing-box has exited or the
// timeout elapses.
func waitForPIDExit(systemType sysinfo.SystemType, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	for {
		pid, err := lookupPID(systemType)
		if err != nil {
			return err
		}
		if pid == "" {
			return nil
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("process still running after %s", timeout)
		}
		time.Sleep(stopPollInterval)
	}
}
