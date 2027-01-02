package instance

import "slices"

// Keep one representative of each distinct path up to a display limit.
// Walk the remaining reachable nodes for role evidence, even on large feeds.
func (t *Topology) trace(nodes map[string]entry, endpoints map[string]bool, in Node, client bool, tag string, rule int, conditional bool) {
	seen := map[string]bool{}
	first := len(t.Paths)
	var walk func(string, []Node, bool)
	walk = func(tag string, path []Node, choice bool) {
		if seen[tag] || len(path) > 64 {
			return
		}
		seen[tag] = true
		n, ok := nodes[tag]
		kind := "outbound"
		if endpoints[tag] {
			kind = "endpoint"
		}
		if !ok {
			n = entry{Tag: tag, Type: "?"}
			kind = "unknown"
		}
		if n.Type == "dns" || n.Type == "block" {
			return
		}
		path = append(path, n.node(kind))
		if n.Type == "selector" || n.Type == "urltest" {
			if n.Default != "" && slices.Contains(n.Outbounds, n.Default) {
				walk(n.Default, path, true)
			}
			for _, member := range n.Outbounds {
				walk(member, path, true)
			}
			return
		}
		if n.Detour != "" {
			walk(n.Detour, path, choice)
			return
		}
		if kind != "unknown" {
			if client {
				if t.Platform == "openwrt" && (in.Type == "tun" || in.Type == "tproxy" || in.Type == "redirect") && t.Forwarding {
					t.record("gateway", in.Tag, n.Tag)
				}
				t.record("client", in.Tag, n.Tag)
			} else if kind == "endpoint" || n.Type == "wireguard" {
				t.record("tunnel", in.Tag, n.Tag)
			} else if n.Type == "direct" {
				t.record("exit", in.Tag, n.Tag)
			} else {
				t.record("relay", in.Tag, n.Tag)
			}
		}
		if len(t.Paths) >= 128 || len(t.Paths)-first >= 16 {
			t.Truncated = true
			return
		}
		t.Paths = append(t.Paths, Path{Steps: slices.Clone(path), Rule: rule, Conditional: choice || conditional})
	}
	walk(tag, []Node{in}, false)
}
