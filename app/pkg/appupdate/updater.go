package appupdate

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"go.uber.org/zap"
)

// Task status values.
const (
	StatusRunning    = "running"
	StatusCompleted  = "completed"
	StatusFailed     = "failed"
	StatusRestarting = "restarting"
)

// tagPattern restricts a user-supplied release tag to a safe shape before it
// is interpolated into a download URL or used as a filesystem-adjacent value.
// Allows: v1.2.3, 1.2.3, v1.2.3-rc.1
var tagPattern = regexp.MustCompile(`^v?\d+(\.\d+){0,2}(-[0-9A-Za-z.]+)?$`)

// restartDelay gives the HTTP layer time to flush the final task-status
// response to the browser before the process re-executes itself.
const restartDelay = 2 * time.Second

// downloadTimeout bounds the release asset download.
const downloadTimeout = 15 * time.Minute

// Task tracks a single self-update run.
type Task struct {
	mu sync.RWMutex

	id          string
	status      string
	message     string
	errMsg      string
	progress    int
	fromVersion string
	toVersion   string
	plan        *IpkPlan
}

// TaskSnapshot is an immutable view of a Task, safe to serialize.
type TaskSnapshot struct {
	ID          string `json:"id"`
	Status      string `json:"status"`
	Message     string `json:"message"`
	Error       string `json:"error"`
	Progress    int    `json:"progress"`
	FromVersion string `json:"from_version"`
	ToVersion   string `json:"to_version"`
	// Plan is set only by an ipk prepare task: the panel has downloaded and
	// verified the package but deliberately does not install it, so the
	// finished task carries the command for the operator to run.
	Plan *IpkPlan `json:"plan,omitempty"`
}

// Snapshot returns a consistent copy of the task's current state.
func (t *Task) Snapshot() TaskSnapshot {
	t.mu.RLock()
	defer t.mu.RUnlock()
	return TaskSnapshot{
		ID:          t.id,
		Status:      t.status,
		Message:     t.message,
		Error:       t.errMsg,
		Progress:    t.progress,
		FromVersion: t.fromVersion,
		ToVersion:   t.toVersion,
		Plan:        t.plan,
	}
}

// ID returns the task identifier.
func (t *Task) ID() string {
	t.mu.RLock()
	defer t.mu.RUnlock()
	return t.id
}

func (t *Task) setProgress(progress int, message string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.progress = progress
	t.message = message
}

func (t *Task) fail(err error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.status = StatusFailed
	t.errMsg = err.Error()
	t.message = "Update failed"
}

func (t *Task) succeed(message string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.status = StatusCompleted
	t.progress = 100
	t.message = message
}

func (t *Task) markRestarting() {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.status = StatusRestarting
	t.message = "Restarting sing-box-easy..."
}

func (t *Task) isTerminal() bool {
	t.mu.RLock()
	defer t.mu.RUnlock()
	return t.status == StatusCompleted || t.status == StatusFailed || t.status == StatusRestarting
}

// Updater downloads a sing-box-easy release, swaps it in on disk and restarts
// the process. Only one update may run at a time.
type Updater struct {
	mu      sync.RWMutex
	tasks   map[string]*Task
	running *Task

	// proxy is an optional HTTP proxy used for GitHub metadata + downloads.
	proxy string

	// token resolves the GitHub access token at call time; may be nil.
	token TokenFunc

	// client is built once and reused: the release cache lives on it, so a
	// per-call client would silently defeat caching and hammer GitHub's
	// unauthenticated rate limit.
	clientOnce sync.Once
	client     *ReleaseClient
	clientErr  error

	// restart is swappable for tests; defaults to restartProcess.
	restart func() error
}

// NewUpdater creates an updater. proxy may be empty and token may be nil
// (GitHub is then called anonymously, at 60 requests/hour per IP).
func NewUpdater(proxy string, token TokenFunc) *Updater {
	return &Updater{
		tasks:   make(map[string]*Task),
		proxy:   proxy,
		token:   token,
		restart: restartProcess,
	}
}

// RateLimit exposes the last observed GitHub rate-limit state, so the UI can
// explain a throttled check instead of just failing.
func (u *Updater) RateLimit() RateLimit {
	client, err := u.releaseClient()
	if err != nil {
		return RateLimit{}
	}
	return client.RateLimitState()
}

// Releases returns the published releases newest-first.
func (u *Updater) Releases(force bool) ([]Release, error) {
	client, err := u.releaseClient()
	if err != nil {
		return nil, err
	}
	return client.ListReleases(force)
}

// Status describes the running version relative to the newest release.
type Status struct {
	CurrentVersion string  `json:"current_version"`
	CurrentKnown   bool    `json:"current_known"`
	LatestVersion  string  `json:"latest_version"`
	LatestURL      string  `json:"latest_url"`
	LatestNotes    string  `json:"latest_notes"`
	PublishedAt    string  `json:"published_at"`
	HasUpdate      bool    `json:"has_update"`
	Prerelease     bool    `json:"prerelease"`
	AssetName      string  `json:"asset_name"`
	Updating       bool    `json:"updating"`
	CheckError     string  `json:"check_error"`
	Task           *string `json:"running_task_id"`
	// SelfUpdate tells the UI which upgrade path applies here, so an opkg
	// install is offered a prepare-and-copy flow instead of an Update button
	// that always fails.
	SelfUpdate SelfUpdateInfo `json:"self_update"`
	// LastPackageInstall is the outcome of the most recent panel-driven opkg
	// install. Read from files the helper left behind: the process that
	// started the install is never the one that sees it finish, and a failed
	// install that restored the old panel would otherwise report nothing.
	LastPackageInstall *PackageInstallResult `json:"last_package_install,omitempty"`
}

// CheckStatus resolves the current version and the newest available release.
// A GitHub failure is reported inside Status.CheckError rather than as an
// error, so the UI can still render the current version.
func (u *Updater) CheckStatus(force bool) *Status {
	status := &Status{
		CurrentVersion: Current(),
		CurrentKnown:   IsKnown(),
		AssetName:      AssetName(),
		SelfUpdate:     DetectSelfUpdate(),
	}
	if status.SelfUpdate.Method == SelfUpdateOpkg {
		status.LastPackageInstall = ReadPackageInstallResult()
	}

	if task := u.RunningTask(); task != nil {
		id := task.ID()
		status.Updating = true
		status.Task = &id
	}

	client, err := u.releaseClient()
	if err != nil {
		status.CheckError = err.Error()
		return status
	}

	latest, err := client.LatestRelease(force)
	if err != nil {
		status.CheckError = err.Error()
		return status
	}

	if status.SelfUpdate.Method == SelfUpdateAPK {
		status.AssetName, _ = packageAsset(latest.TagName, status.SelfUpdate)
	}
	status.LatestVersion = latest.TagName
	status.LatestURL = latest.HTMLURL
	status.LatestNotes = latest.Body
	status.Prerelease = latest.Prerelease
	if !latest.PublishedAt.IsZero() {
		status.PublishedAt = latest.PublishedAt.UTC().Format(time.RFC3339)
	}
	status.HasUpdate = IsNewer(latest.TagName, status.CurrentVersion)

	return status
}

// GetTask returns a task by ID.
func (u *Updater) GetTask(id string) (*Task, error) {
	u.mu.RLock()
	defer u.mu.RUnlock()

	task, ok := u.tasks[id]
	if !ok {
		return nil, fmt.Errorf("update task %q not found", id)
	}
	return task, nil
}

// RunningTask returns the in-flight task, or nil when idle.
func (u *Updater) RunningTask() *Task {
	u.mu.RLock()
	defer u.mu.RUnlock()

	if u.running == nil || u.running.isTerminal() {
		return nil
	}
	return u.running
}

// StartUpdate begins an update to the given tag. An empty tag means "latest".
// Returns an error when another update is already running, when the tag is
// malformed, or when the target release does not exist.
func (u *Updater) StartUpdate(tag string) (*Task, error) {
	// ipk installs are owned by opkg — a tarball swap would desync its file
	// registry, so those updates go through the package manager instead.
	//
	// The advice is conditional: `opkg upgrade` only works when a configured
	// feed actually carries the package, which for a GitHub-released ipk it
	// usually does not. Sending the operator to a command that cannot work is
	// what the old unconditional message did.
	if info := DetectSelfUpdate(); info.Method == SelfUpdateAPK {
		return nil, fmt.Errorf("managed by apk; prepare the APK package instead")
	} else if info.Method == SelfUpdateOpkg {
		if info.FeedProvides {
			return nil, fmt.Errorf("this instance is managed by opkg; update it with %q", feedUpgradeCommand())
		}
		return nil, fmt.Errorf("this instance is managed by opkg and no configured feed provides %s; "+
			"use the prepare-package action to download and verify the %s .ipk, then install it with opkg",
			opkgPackageName, info.Architecture)
	}

	tag = strings.TrimSpace(tag)
	if tag != "" && !tagPattern.MatchString(tag) {
		return nil, fmt.Errorf("invalid version tag: %q (expected something like v1.2.3)", tag)
	}

	client, err := u.releaseClient()
	if err != nil {
		return nil, err
	}

	var target *Release
	if tag == "" {
		target, err = client.LatestRelease(true)
	} else {
		target, err = client.FindRelease(tag)
	}
	if err != nil {
		return nil, err
	}

	u.mu.Lock()
	if u.running != nil && !u.running.isTerminal() {
		id := u.running.id
		u.mu.Unlock()
		return nil, fmt.Errorf("an update is already in progress (task %s)", id)
	}

	task := &Task{
		id:          fmt.Sprintf("update_%d", time.Now().UnixNano()),
		status:      StatusRunning,
		message:     "Preparing update...",
		fromVersion: Current(),
		toVersion:   target.TagName,
	}
	u.tasks[task.id] = task
	u.running = task
	u.mu.Unlock()

	logger.Info("Starting self-update",
		zap.String("task_id", task.id),
		zap.String("from", task.fromVersion),
		zap.String("to", task.toVersion),
	)

	go u.run(task, target.TagName)

	return task, nil
}

func (u *Updater) run(task *Task, tag string) {
	if err := u.performUpdate(task, tag); err != nil {
		logger.Error("Self-update failed",
			zap.String("task_id", task.ID()),
			zap.String("tag", tag),
			zap.Error(err),
		)
		task.fail(err)
		return
	}

	task.succeed(fmt.Sprintf("Updated to %s. Restarting...", tag))
	logger.Info("Self-update installed, scheduling restart",
		zap.String("task_id", task.ID()),
		zap.String("tag", tag),
	)

	// Restart out-of-band so the final task-status poll still gets a response.
	go func() {
		time.Sleep(restartDelay)
		task.markRestarting()
		if err := u.restart(); err != nil {
			logger.Error("Failed to restart after update; a manual restart is required", zap.Error(err))
		}
	}()
}

// performUpdate downloads, verifies and installs the release identified by tag.
func (u *Updater) performUpdate(task *Task, tag string) error {
	installDir, err := InstallDir()
	if err != nil {
		return fmt.Errorf("failed to locate the install directory: %w", err)
	}

	// Staging lives inside the install dir so the final moves are same-filesystem
	// renames (atomic, and they cannot fail with EXDEV).
	stagingDir := filepath.Join(installDir, ".update-staging")
	if err := os.RemoveAll(stagingDir); err != nil {
		return fmt.Errorf("failed to clear the staging directory: %w", err)
	}
	defer os.RemoveAll(stagingDir)

	task.setProgress(5, "Downloading "+AssetName()+"...")
	archivePath := filepath.Join(stagingDir, AssetName())
	if err := os.MkdirAll(stagingDir, 0o755); err != nil {
		return fmt.Errorf("failed to create the staging directory: %w", err)
	}

	sum, err := u.download(task, AssetURL(tag), archivePath)
	if err != nil {
		return err
	}

	task.setProgress(60, "Verifying checksum...")
	if err := u.verifyChecksum(tag, sum); err != nil {
		return err
	}

	task.setProgress(70, "Extracting package...")
	extractDir := filepath.Join(stagingDir, "extract")
	if err := extractTarGz(archivePath, extractDir); err != nil {
		return err
	}

	task.setProgress(85, "Installing files...")
	if err := installRelease(installDir, extractDir); err != nil {
		return err
	}

	if err := writeVersionFile(installDir, tag); err != nil {
		// Non-fatal: the binary may still carry a build-time stamp.
		logger.Warn("Failed to write the version file", zap.Error(err))
	}

	task.setProgress(95, "Installed. Preparing to restart...")
	return nil
}

// releaseClient returns the shared, cache-bearing GitHub client.
func (u *Updater) releaseClient() (*ReleaseClient, error) {
	u.clientOnce.Do(func() {
		u.client, u.clientErr = NewReleaseClient(u.proxy, u.token)
	})
	return u.client, u.clientErr
}
