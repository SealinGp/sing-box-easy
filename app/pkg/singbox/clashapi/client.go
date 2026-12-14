// Package clashapi is the panel's client for sing-box's Clash-compatible API.
//
// It exists so the secret and the controller address are resolved in ONE place.
// The API is the only channel to a running sing-box's state — what it resolved,
// which connections are open, which rule each one matched — and two callers
// already need it (the DNS probe, the route probe) with a third (live traffic)
// on the way. Each growing its own copy of "turn `external_controller` into a
// URL, attach the bearer, classify the status code" is how one of them ends up
// rewriting `0.0.0.0` and another does not.
//
// Everything here is plain HTTP. sing-box serves its streaming endpoints over
// WebSocket for browsers, but every one of them also answers a plain GET —
// `/connections` returns a snapshot, `/traffic` writes chunked JSON — so the
// panel needs no WebSocket dependency and no upgrade handshake.
package clashapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sagernet/sing-box/option"
)

// defaultTimeout bounds controller requests. Delay adds its own probe budget
// and distinguishes an inconclusive response timeout from controller failures.
const defaultTimeout = 10 * time.Second

// ErrDisabled is returned when the config has no clash_api block, so there is
// no way to ask the running sing-box anything.
var ErrDisabled = errors.New("clash_api is not enabled in the sing-box config")

// ErrUnauthorized is returned when sing-box rejects the secret.
var ErrUnauthorized = errors.New("clash api rejected the request: check experimental.clash_api.secret")

// Client talks to one sing-box Clash API.
type Client struct {
	baseURL string
	secret  string
	http    *http.Client
}

// New builds a client from the sing-box config's experimental block. It returns
// ErrDisabled when no external controller is configured.
func New(experimental *option.ExperimentalOptions) (*Client, error) {
	if experimental == nil || experimental.ClashAPI == nil {
		return nil, ErrDisabled
	}
	return NewFromValues(experimental.ClashAPI.ExternalController, experimental.ClashAPI.Secret)
}

// NewFromValues builds a client from the two clash_api fields the transport
// actually needs. Callers reading a raw, newer-version config can use this
// without decoding the entire experimental section through an older schema.
func NewFromValues(externalController, secret string) (*Client, error) {
	controller := strings.TrimSpace(externalController)
	if controller == "" {
		return nil, ErrDisabled
	}

	base, err := ControllerURL(controller)
	if err != nil {
		return nil, err
	}

	return &Client{
		baseURL: base,
		secret:  strings.TrimSpace(secret),
		http:    &http.Client{Timeout: defaultTimeout},
	}, nil
}

// BaseURL is the resolved controller URL, for messages that name it.
func (c *Client) BaseURL() string {
	return c.baseURL
}

// ControllerURL turns an `external_controller` value into a base URL.
//
// The value is a LISTEN address, not a URL: it may be "127.0.0.1:9090",
// ":9090" or "0.0.0.0:9090". A wildcard or empty host is a bind address, not a
// reachable one, so it is rewritten to loopback — the panel and sing-box run on
// the same host.
func ControllerURL(controller string) (string, error) {
	if strings.Contains(controller, "://") {
		parsed, err := url.Parse(controller)
		if err != nil {
			return "", fmt.Errorf("invalid external_controller %q: %w", controller, err)
		}
		return strings.TrimSuffix(parsed.String(), "/"), nil
	}

	host, port, err := net.SplitHostPort(controller)
	if err != nil {
		return "", fmt.Errorf("invalid external_controller %q: %w", controller, err)
	}
	switch host {
	case "", "0.0.0.0", "::", "[::]":
		host = "127.0.0.1"
	}

	return "http://" + net.JoinHostPort(host, port), nil
}

// Get performs one GET against `path` (which may carry a query string) and
// decodes the JSON body into `into`.
//
// Status handling is deliberately narrow: 200 decodes, 401 is ErrUnauthorized
// so callers can say "check the secret" instead of "status 401", and anything
// else is reported with its code. sing-box's error bodies are one-line JSON
// and add nothing a status code does not.
func (c *Client) Get(ctx context.Context, path string, into any) error {
	return c.request(ctx, http.MethodGet, path, http.StatusOK, into)
}

func (c *Client) FlushDNSCache(ctx context.Context) error {
	return c.request(ctx, http.MethodPost, "/cache/dns/flush", http.StatusNoContent, nil)
}

func (c *Client) request(ctx context.Context, method, path string, want int, into any) error {
	request, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, nil)
	if err != nil {
		return fmt.Errorf("failed to build clash api request: %w", err)
	}
	if c.secret != "" {
		request.Header.Set("Authorization", "Bearer "+c.secret)
	}

	response, err := c.http.Do(request)
	if err != nil {
		return fmt.Errorf("clash api unreachable at %s: %w", c.baseURL, err)
	}
	defer response.Body.Close()

	switch response.StatusCode {
	case want:
	case http.StatusUnauthorized:
		return ErrUnauthorized
	default:
		return fmt.Errorf("clash api returned status %d", response.StatusCode)
	}

	if into == nil {
		return nil
	}
	if err := json.NewDecoder(response.Body).Decode(into); err != nil {
		return fmt.Errorf("failed to decode clash api response: %w", err)
	}
	return nil
}

// RunningVersion reads the process reporting through Clash. A missing or
// unrecognised response never falls back to the version installed on disk.
func (c *Client) RunningVersion(parent context.Context) string {
	ctx, cancel := context.WithTimeout(parent, time.Second)
	defer cancel()
	var payload struct {
		Version string `json:"version"`
	}
	if err := c.Get(ctx, "/version", &payload); err != nil {
		return ""
	}
	version, ok := strings.CutPrefix(payload.Version, "sing-box ")
	if !ok || len(version) > 100 {
		return ""
	}
	return strings.TrimSpace(version)
}
