package appupdate

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"go.uber.org/zap"
)

// download fetches url into destPath and returns the sha256 of the content.
func (u *Updater) download(task *Task, downloadURL, destPath string) (string, error) {
	client := &http.Client{Timeout: downloadTimeout}
	if u.proxy != "" {
		proxyURL, err := url.Parse(u.proxy)
		if err != nil {
			return "", fmt.Errorf("invalid proxy URL: %w", err)
		}
		client.Transport = &http.Transport{Proxy: http.ProxyURL(proxyURL)}
	}

	req, err := http.NewRequest(http.MethodGet, downloadURL, nil)
	if err != nil {
		return "", fmt.Errorf("failed to build the download request: %w", err)
	}
	req.Header.Set("User-Agent", "sing-box-easy")

	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("failed to download the release asset: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download failed with HTTP %d for %s", resp.StatusCode, downloadURL)
	}

	out, err := os.Create(destPath)
	if err != nil {
		return "", fmt.Errorf("failed to create the download file: %w", err)
	}
	defer out.Close()

	hasher := sha256.New()
	written, err := io.Copy(io.MultiWriter(out, hasher), &progressReader{
		reader: resp.Body,
		total:  resp.ContentLength,
		onTick: func(read, total int64) {
			// Map the download onto the 5–60% band of the overall task.
			pct := 5
			label := fmt.Sprintf("Downloading... (%.1f MB)", float64(read)/(1024*1024))
			if total > 0 {
				pct = 5 + int(float64(read)/float64(total)*55)
				label = fmt.Sprintf("Downloading... %.1f/%.1f MB",
					float64(read)/(1024*1024), float64(total)/(1024*1024))
			}
			task.setProgress(pct, label)
		},
	})
	if err != nil {
		return "", fmt.Errorf("failed to write the release asset: %w", err)
	}
	if written == 0 {
		return "", fmt.Errorf("downloaded an empty release asset from %s", downloadURL)
	}
	if err := out.Sync(); err != nil {
		return "", fmt.Errorf("failed to flush the release asset: %w", err)
	}

	return hex.EncodeToString(hasher.Sum(nil)), nil
}

// verifyChecksum compares the downloaded sum against the published .sha256
// sidecar. A missing sidecar is tolerated (older releases may not have one);
// a mismatching one is fatal.
func (u *Updater) verifyChecksum(tag, actualSum string) error {
	client := &http.Client{Timeout: apiTimeout}
	if u.proxy != "" {
		proxyURL, err := url.Parse(u.proxy)
		if err != nil {
			return fmt.Errorf("invalid proxy URL: %w", err)
		}
		client.Transport = &http.Transport{Proxy: http.ProxyURL(proxyURL)}
	}

	resp, err := client.Get(ChecksumURL(tag))
	if err != nil {
		logger.Warn("Checksum sidecar unreachable; skipping verification",
			zap.String("tag", tag), zap.Error(err))
		return nil
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		logger.Warn("Checksum sidecar not published; skipping verification",
			zap.String("tag", tag), zap.Int("status", resp.StatusCode))
		return nil
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return fmt.Errorf("failed to read the checksum file: %w", err)
	}

	// Format: "<sha256>  <filename>"
	fields := strings.Fields(string(body))
	if len(fields) == 0 {
		return fmt.Errorf("checksum file for %s is empty", tag)
	}
	expected := strings.ToLower(fields[0])

	if expected != actualSum {
		return fmt.Errorf("checksum mismatch for %s: expected %s, got %s", tag, expected, actualSum)
	}
	return nil
}

// httpClient builds a client that honours the configured proxy.
func (u *Updater) httpClient(timeout time.Duration) (*http.Client, error) {
	client := &http.Client{Timeout: timeout}
	if u.proxy == "" {
		return client, nil
	}
	proxyURL, err := url.Parse(u.proxy)
	if err != nil {
		return nil, fmt.Errorf("invalid proxy URL: %w", err)
	}
	client.Transport = &http.Transport{Proxy: http.ProxyURL(proxyURL)}
	return client, nil
}

// fetchText GETs a small text resource (a checksum sidecar). The response is
// length-limited: it is remote input, and nothing legitimate here is large.
func (u *Updater) fetchText(target string) (string, error) {
	client, err := u.httpClient(apiTimeout)
	if err != nil {
		return "", err
	}

	resp, err := client.Get(target)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("GET %s returned HTTP %d", target, resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if err != nil {
		return "", fmt.Errorf("failed to read %s: %w", target, err)
	}
	return string(body), nil
}

// progressReader wraps a reader and reports throughput at most ~4x/second.
type progressReader struct {
	reader   io.Reader
	total    int64
	read     int64
	lastTick time.Time
	onTick   func(read, total int64)
}

func (p *progressReader) Read(b []byte) (int, error) {
	n, err := p.reader.Read(b)
	p.read += int64(n)

	if p.onTick != nil && (time.Since(p.lastTick) > 250*time.Millisecond || err == io.EOF) {
		p.lastTick = time.Now()
		p.onTick(p.read, p.total)
	}
	return n, err
}
