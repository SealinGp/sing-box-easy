// Package instance projects the panel's local configuration onto a graph of
// reachable hops. Only explicitly selected, non-secret fields leave this package.
package instance

import (
	"encoding/json"
	"net"
	"os"
	"slices"
	"strconv"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
)

type Service struct {
	Config   *config.Manager
	Settings *settings.Service
	Platform string
}
type Identity struct {
	Host        string            `json:"host"`
	Platform    string            `json:"platform"`
	Forwarding  bool              `json:"forwarding"`
	Profile     settings.Instance `json:"profile"`
	Roles       []string          `json:"roles"`
	Evidence    []Evidence        `json:"evidence"`
	Summary     *Path             `json:"summary,omitempty"`
	Unavailable bool              `json:"unavailable,omitempty"`
}
type Evidence struct {
	Role string `json:"role"`
	From string `json:"from"`
	Via  string `json:"via"`
}
type Node struct {
	Tag    string `json:"tag"`
	Type   string `json:"type"`
	Kind   string `json:"kind"`
	Target string `json:"target,omitempty"`
	Port   int    `json:"port,omitempty"`
	Count  int    `json:"count,omitempty"`
}
type Path struct {
	Steps       []Node `json:"steps"`
	Rule        int    `json:"rule"`
	Conditional bool   `json:"conditional"`
}
type Topology struct {
	Identity
	Paths     []Path `json:"paths"`
	Truncated bool   `json:"truncated"`
}

func (s *Service) Read() (Topology, error) {
	var t Topology
	p, err := s.Settings.Instance()
	if err != nil {
		return t, err
	}
	t.Host, _ = os.Hostname()
	t.Platform = s.Platform
	t.Profile = p
	forwarding, _ := os.ReadFile("/proc/sys/net/ipv4/ip_forward")
	t.Forwarding = strings.TrimSpace(string(forwarding)) == "1"
	doc, err := s.Config.GetConfigDocument()
	if err != nil || t.analyze(doc.Raw) != nil {
		t.Unavailable = true
	}
	return t, nil
}

type entry struct {
	Tag, Type, Detour, Server, Default string
	ServerPort                         int `json:"server_port"`
	ListenPort                         int `json:"listen_port"`
	OverridePort                       int `json:"override_port"`
	Listen                             string
	Outbounds                          []string
	Peers                              []struct {
		Address string
		Port    int
	}
	ExitNode string `json:"exit_node"`
}
type document struct {
	Inbounds, Outbounds, Endpoints []entry
	Route                          struct {
		Final string
		Rules []map[string]any
	}
}

func (t *Topology) record(role, from, via string) {
	if !slices.Contains(t.Roles, role) {
		t.Roles = append(t.Roles, role)
		t.Evidence = append(t.Evidence, Evidence{role, from, via})
	}
}

func address(host string, port int) string {
	if strings.ContainsAny(host, "@/?#") {
		return ""
	}
	if host == "" || port == 0 {
		return host
	}
	return net.JoinHostPort(strings.Trim(host, "[]"), strconv.Itoa(port))
}

func (e entry) node(kind string) Node {
	n := Node{Tag: e.Tag, Type: e.Type, Kind: kind}
	switch kind {
	case "inbound":
		n.Port = e.ListenPort
	case "endpoint":
		n.Count = len(e.Peers)
		if len(e.Peers) == 1 {
			n.Target = address(e.Peers[0].Address, e.Peers[0].Port)
		}
		if e.Type == "tailscale" {
			n.Target = address(e.ExitNode, 0)
		}
	case "outbound":
		n.Target = address(e.Server, e.ServerPort)
		n.Count = len(e.Outbounds)
	}
	return n
}

func (t *Topology) analyze(raw []byte) error {
	var doc document
	if err := json.Unmarshal(raw, &doc); err != nil {
		return err
	}
	nodes := map[string]entry{}
	endpoints := map[string]bool{}
	for _, e := range doc.Outbounds {
		nodes[e.Tag] = e
	}
	for _, e := range doc.Endpoints {
		nodes[e.Tag] = e
		endpoints[e.Tag] = true
	}
	final := doc.Route.Final
	if final == "" && len(doc.Outbounds) > 0 {
		final = doc.Outbounds[0].Tag
	}
	for idx, in := range append(doc.Inbounds, doc.Endpoints...) {
		kind := "inbound"
		if idx >= len(doc.Inbounds) {
			kind = "endpoint"
		}
		if in.Type == "direct" && (in.ListenPort == 53 || in.OverridePort == 53) {
			continue
		}
		client := false
		switch in.Type {
		case "tun", "tproxy", "redirect", "mixed", "socks", "http":
			client = true
		}
		if net.ParseIP(in.Listen).IsLoopback() {
			client = true
		}
		// Only an explicit inbound matcher establishes ingress on a dual-use endpoint.
		done := false
		for i, r := range doc.Route.Rules {
			if !matches(r, in.Tag, kind == "endpoint") {
				continue
			}
			action, _ := r["action"].(string)
			tag, _ := r["outbound"].(string)
			cond := conditional(r)
			switch action {
			case "", "route", "bypass":
				if tag == "" {
					continue
				}
				t.trace(nodes, endpoints, in.node(kind), client, tag, i, cond)
			case "reject", "hijack-dns":
			default:
				continue
			}
			if !cond {
				done = true
				break
			}
		}
		if !done && kind != "endpoint" && (final != "" || len(doc.Outbounds) > 0) {
			t.trace(nodes, endpoints, in.node(kind), client, final, -1, false)
		}
	}
	// Give a reachable tunnel or relay priority over a generic direct fallback.
	if len(t.Paths) > 0 {
		best := 0
		score := func(p Path) int {
			n := p.Steps[len(p.Steps)-1]
			if n.Kind == "endpoint" {
				return 3
			}
			if n.Target != "" {
				return 2
			}
			if n.Kind == "unknown" {
				return 0
			}
			return 1
		}
		for i, p := range t.Paths {
			if score(p) > score(t.Paths[best]) {
				best = i
			}
		}
		t.Paths[best], t.Paths[0] = t.Paths[0], t.Paths[best]
		t.Summary = &t.Paths[0]
	}
	return nil
}

func matches(r map[string]any, tag string, explicit bool) bool {
	var match bool
	switch v := r["inbound"].(type) {
	case string:
		match = v == tag
	case []any:
		match = slices.Contains(v, any(tag))
	default:
		return !explicit
	}
	if r["invert"] == true {
		return !match || conditional(r)
	}
	return match
}
func conditional(r map[string]any) bool {
	for k := range r {
		switch k {
		case "action", "outbound", "inbound", "invert":
			continue
		default:
			return true
		}
	}
	return false
}
