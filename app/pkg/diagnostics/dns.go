package diagnostics

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/dns"
	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/ruleset"
	configpkg "github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/sagernet/sing-box/option"
	singjson "github.com/sagernet/sing/common/json"
)

type DNSProbeRequest struct {
	Domain string `json:"domain"`
	// Type is a DNS record type; defaults to A.
	Type string `json:"type"`
	// CompareServers additionally queries each directly reachable configured
	// resolver so their answers can be compared. Off by default because it
	// sends real traffic to every upstream.
	CompareServers bool `json:"compare_servers"`
}

func (h *Service) logTailer() dns.LogTailer {
	if h.serviceController == nil {
		return nil
	}
	return func(lines int, afterCursor string) ([]string, string, error) {
		chunk, err := h.serviceController.TailLogs(lines, afterCursor)
		if err != nil {
			return nil, "", err
		}
		return chunk.Lines, chunk.Cursor, nil
	}
}

// Preserve unsupported server identities for display. Never attempt a direct
// comparison with a partially decoded server (it may depend on a detour).
func decodeProbeServers(rawDNS json.RawMessage) (*option.DNSOptions, error) {
	var section struct {
		Servers  []json.RawMessage `json:"servers"`
		Final    string            `json:"final"`
		Strategy json.RawMessage   `json:"strategy"`
	}
	if err := json.Unmarshal(rawDNS, &section); err != nil {
		return nil, fmt.Errorf("read DNS settings: %w", err)
	}
	ctx := configpkg.CreateContext(context.Background())
	options := &option.DNSOptions{}
	options.Final = section.Final
	if len(section.Strategy) > 0 {
		var strategy option.DomainStrategy
		if singjson.UnmarshalContext(ctx, section.Strategy, &strategy) == nil {
			options.Strategy = strategy
		}
	}
	for _, raw := range section.Servers {
		var server option.DNSServerOptions
		if err := singjson.UnmarshalContext(ctx, raw, &server); err != nil {
			var identity struct {
				Type string `json:"type"`
				Tag  string `json:"tag"`
			}
			if json.Unmarshal(raw, &identity) != nil || identity.Type == "" {
				continue
			}
			server = option.DNSServerOptions{Tag: identity.Tag, Type: identity.Type}
		}
		options.Servers = append(options.Servers, server)
	}
	return options, nil
}

// DNSRun captures a consistent configuration projection before streaming starts.
//
// It owns a rule-set loader, which may hold an open handle on sing-box's cache
// file (or a temporary copy of it), so every caller MUST Close the run. The
// loader is built once per run rather than per rule: a real config reaches the
// same sets from many rules, and its memo is what keeps the binary fallback
// affordable.
type DNSRun struct {
	cfg     *option.Options
	options dns.Options
	sets    *ruleset.Loader
}

func (h *Service) PrepareDNS(req DNSProbeRequest) (*DNSRun, error) {
	snapshot, err := h.probeConfig()
	if err != nil {
		return nil, err
	}
	cfg := &snapshot.options
	cfg.DNS, _ = decodeProbeServers(snapshot.dns)
	sets := h.ruleSetLoader(cfg)
	return &DNSRun{
		cfg:  cfg,
		sets: sets,
		options: dns.Options{
			Domain:         req.Domain,
			QueryType:      req.Type,
			CompareServers: req.CompareServers,
			Tailer:         h.logTailer(),
			RevisionUnchanged: func() bool {
				current, err := h.configManager.GetConfigDocument()
				return err == nil && sha256.Sum256(current.Raw) == snapshot.revision
			},
			RawDNS: snapshot.dns,
			Sets:   sets,
		},
	}, nil
}

// Close releases the cache-file handle the loader may hold. Safe to call more
// than once.
func (r *DNSRun) Close() {
	if r != nil && r.sets != nil {
		r.sets.Close()
		r.sets = nil
	}
}

func (r *DNSRun) Run() (*dns.Result, error) { return dns.Run(r.cfg, r.options) }

func (r *DNSRun) Stream(emit func(dns.Stage, *dns.Result) error) (*dns.Result, error) {
	return dns.RunStaged(r.cfg, r.options, emit)
}
