package dependency

import (
	"fmt"
	"sort"
)

const (
	Outbound         = "outbound"
	Inbound          = "inbound"
	DNS              = "dns"
	Set              = "rule_set"
	HTTP             = "http_client"
	Certificate      = "certificate_provider"
	Result           = "dns_result"
	NetworkNamespace = "network_namespace"
)

type Key struct {
	Kind string `json:"kind"`
	Tag  string `json:"tag"`
}

type Reference struct {
	Target   Key    `json:"target"`
	Path     string `json:"path"`
	Owner    Key    `json:"owner"`
	Implicit bool   `json:"implicit,omitempty"`
	replace  func(string)
}

type definition struct {
	record object
	path   string
}

type Graph struct {
	root         object
	nodes        map[Key]definition
	refs         []Reference
	reverse      map[Key][]Reference
	templates    map[Key][]Key
	anonymousDNS bool
	known        map[string]bool
	issues       map[string]Problem
	first        map[string]Key
	edges        map[Key][]Key
}

// Index accepts a private copy. Mutations are limited to explicitly typed fields.
func Index(root object) *Graph {
	g := &Graph{
		root:      root,
		reverse:   map[Key][]Reference{},
		templates: map[Key][]Key{},
		nodes:     map[Key]definition{},
		known:     map[string]bool{},
		issues:    map[string]Problem{},
		first:     map[string]Key{},
		edges:     map[Key][]Key{},
	}
	dns, route := obj(root["dns"]), obj(root["route"])
	for _, section := range []struct {
		kind, path string
		values     any
	}{
		{Outbound, "outbounds", root["outbounds"]}, {Outbound, "endpoints", root["endpoints"]},
		{Inbound, "inbounds", root["inbounds"]}, {HTTP, "http_clients", root["http_clients"]},
		{Certificate, "certificate_providers", root["certificate_providers"]},
		{DNS, "dns.servers", dns["servers"]}, {Set, "route.rule_set", route["rule_set"]},
		{"service", "services", root["services"]},
		{NetworkNamespace, "network_namespaces", root["network_namespaces"]},
	} {
		for i, v := range list(section.values) {
			o := obj(v)
			path := fmt.Sprintf("%s[%d]", section.path, i)
			k := Key{section.kind, str(o["tag"])}
			if section.kind == Set && list(o["tag"]) != nil {
				k = Key{"rule_set_template", path}
				for j, t := range list(o["tag"]) {
					g.templates[k] = append(g.templates[k], Key{Set, str(t)})
					g.define(Key{Set, str(t)}, o, path, fmt.Sprintf("%s.tag[%d]", path, j))
				}
			} else if k.Tag != "" {
				g.define(k, o, path, path+".tag")
				if i == 0 && section.path != "endpoints" {
					g.first[k.Kind] = k
				}
			}
			g.entry(o, path, k)
		}
	}
	g.rules(list(route["rules"]), "route.rules", "route", 0)
	g.rules(list(dns["rules"]), "dns.rules", "dns", 0)
	for _, d := range []struct {
		scope             object
		path, field, kind string
	}{
		{route, "route", "final", Outbound}, {dns, "dns", "final", DNS}, {route, "route", "default_http_client", HTTP},
	} {
		if str(d.scope[d.field]) != "" {
			g.ref(d.scope, d.field, d.path, d.kind, Key{})
		} else if first := g.first[d.kind]; first.Tag != "" {
			g.refs = append(g.refs, Reference{Path: d.path + "." + d.field, Target: first, Implicit: true})
		}
	}
	g.resolver(route, "default_domain_resolver", "route", Key{})
	if len(list(dns["servers"])) == 1 && route["default_domain_resolver"] == nil && g.first[DNS].Tag != "" {
		g.refs = append(g.refs, Reference{Path: "route.default_domain_resolver", Target: g.first[DNS], Implicit: true})
	}
	g.dial(obj(root["ntp"]), "ntp", Key{})
	stats := obj(obj(obj(root["experimental"])["v2ray_api"])["stats"])
	g.ref(stats, "inbounds", "experimental.v2ray_api.stats", Inbound, Key{})
	g.ref(stats, "outbounds", "experimental.v2ray_api.stats", Outbound, Key{})
	for _, field := range []string{"geoip", "geosite"} {
		g.ref(obj(route[field]), "download_detour", "route."+field, Outbound, Key{})
	}
	clash := obj(obj(root["experimental"])["clash_api"])
	g.ref(clash, "external_ui_download_detour", "experimental.clash_api", Outbound, Key{})
	g.literals()
	for _, r := range g.refs {
		g.reverse[r.Target] = append(g.reverse[r.Target], r)
	}
	g.validate()
	return g
}

func (g *Graph) define(key Key, o object, path, field string) {
	g.known[field] = true
	if _, exists := g.nodes[key]; exists || key.Tag == "" {
		g.issues["duplicate:"+key.Kind+":"+key.Tag] = newProblem(ProblemDuplicate, path+".tag", key, "duplicate or empty "+key.Kind+" tag")
	}
	g.nodes[key] = definition{o, path}
}

// Preserve scalar vs list representation and the order of matchers and groups.
func (g *Graph) ref(o object, field, path, kind string, owner Key) {
	base := path + "." + field
	add := func(tag, p string, replace func(string)) {
		if tag == "" {
			return
		}
		g.known[p] = true
		if field == "outbound" && tag == "any" && owner.Kind == "dns_rule" {
			return
		}
		target := Key{kind, tag}
		g.refs = append(g.refs, Reference{target, p, owner, false, replace})
		if owner.Tag != "" {
			g.edges[owner] = append(g.edges[owner], target)
		}
	}
	if s, ok := o[field].(string); ok {
		add(s, base, func(v string) { o[field] = v })
	}
	a := list(o[field])
	for i, item := range a {
		add(str(item), fmt.Sprintf("%s[%d]", base, i), func(v string) { a[i] = v })
	}
}

func (g *Graph) resolver(o object, field, path string, k Key) {
	if child := obj(o[field]); child != nil {
		g.ref(child, "server", path+"."+field, DNS, k)
	} else {
		g.ref(o, field, path, DNS, k)
	}
}

func (g *Graph) dial(o object, path string, k Key) {
	g.ref(o, "netns", path, NetworkNamespace, k)
	g.ref(o, "detour", path, Outbound, k)
	for _, field := range []string{"domain_resolver", "stun_domain_resolver", "address_resolver"} {
		g.resolver(o, field, path, k)
	}
}

func (g *Graph) client(o object, path string, k Key) {
	if child := obj(o["http_client"]); child != nil {
		g.dial(child, path+".http_client", k)
	} else {
		g.ref(o, "http_client", path, HTTP, k)
	}
}

func (g *Graph) entry(o object, path string, k Key) {
	typ := str(o["type"])
	g.entryLiterals(o, path)
	switch k.Kind {
	case Inbound:
		g.ref(o, "netns", path, NetworkNamespace, k)
		g.ref(o, "detour", path, Inbound, k)
		for _, field := range []string{"route_address_set", "route_exclude_address_set"} {
			g.ref(o, field, path, Set, k)
		}
	case Set, "rule_set_template":
		g.ref(o, "download_detour", path, Outbound, k)
		if typ == "remote" && str(o["download_detour"]) == "" && str(o["http_client"]) == "" && len(obj(o["http_client"])) == 0 {
			client := g.first[HTTP]
			if tag := str(obj(g.root["route"])["default_http_client"]); tag != "" {
				client = Key{HTTP, tag}
			}
			if client.Tag != "" {
				g.refs = append(g.refs, Reference{Owner: k, Path: path + ".http_client", Target: client, Implicit: true})
			}
		}
	case Outbound:
		g.dial(o, path, k)
		if typ == "selector" || typ == "urltest" {
			g.ref(o, "outbounds", path, Outbound, k)
			g.ref(o, "default", path, Outbound, k)
			members := list(o["outbounds"])
			if len(members) == 0 && str(o["outbounds"]) == "" {
				g.issues["empty:"+k.Tag] = newProblem(ProblemEmptyGroup, path+".outbounds", k, "empty group "+k.Tag)
			}
			if def := str(o["default"]); def != "" && !member(o["outbounds"], def) {
				g.issues["default:"+k.Tag+":"+def] = newProblem(ProblemDefault, path+".default", Key{Outbound, def}, "selector default is not a member")
			}
		}
	default:
		g.dial(o, path, k)
	}
	if k.Kind == DNS || k.Kind == Certificate {
		g.ref(o, "endpoint", path, Outbound, k)
	}
	g.ref(o, "verify_client_endpoint", path, Outbound, k)
	g.client(o, path, k)
	tls := obj(o["tls"])
	g.ref(tls, "certificate_provider", path+".tls", Certificate, k)
	g.dial(obj(obj(tls["reality"])["handshake"]), path+".tls.reality.handshake", k)
	inline := obj(tls["certificate_provider"])
	g.ref(inline, "endpoint", path+".tls.certificate_provider", Outbound, k)
	g.client(inline, path+".tls.certificate_provider", k)
	if typ == "derp" {
		for _, field := range []string{"mesh_with", "verify_client_url"} {
			if v := obj(o[field]); v != nil {
				g.dial(v, path+"."+field, k)
			}
			for i, v := range list(o[field]) {
				g.dial(obj(v), fmt.Sprintf("%s.%s[%d]", path, field, i), k)
			}
		}
	}
	g.client(obj(tls["acme"]), path+".tls.acme", k)
	for _, field := range []string{"realm", "dashboard"} {
		g.client(obj(o[field]), path+"."+field, k)
	}
}

func member(raw any, tag string) bool {
	if str(raw) == tag {
		return true
	}
	for _, v := range list(raw) {
		if str(v) == tag {
			return true
		}
	}
	return false
}

func (g *Graph) rules(entries []any, base, scope string, depth int) {
	for i, item := range entries {
		o := obj(item)
		path := fmt.Sprintf("%s[%d]", base, i)
		owner := Key{scope + "_rule", path}
		g.fields(o, path, ruleLiterals)
		g.ref(o, "rule_set", path, Set, owner)
		g.ref(o, "inbound", path, Inbound, owner)
		g.ref(o, "outbound", path, Outbound, owner)
		g.ref(o, "server", path, DNS, owner)
		if scope == "dns" {
			g.ref(o, "match_response", path, Result, owner)
			if !g.anonymousDNS && (o["match_response"] == true || o["action"] == "respond" && str(o["match_response"]) == "") {
				g.issues["anonymous:"+path] = newProblem(ProblemOrder, path, Key{}, "missing earlier untagged DNS evaluation")
			}
			if result := str(o["match_response"]); result != "" {
				if _, ok := g.nodes[Key{Result, result}]; !ok {
					g.issues["order:"+path+":"+result] = newProblem(ProblemOrder, path+".match_response", Key{Result, result}, "missing earlier DNS evaluation")
				}
			}
		}
		g.rules(list(o["rules"]), path+".rules", scope, depth+1)
		if scope == "dns" && depth == 0 && o["action"] == "evaluate" {
			if tag := str(o["tag"]); tag != "" {
				g.define(Key{Result, tag}, o, path, path+".tag")
			} else {
				g.anonymousDNS = true
			}
		}
	}
}

func (g *Graph) References(k Key) []Reference {
	return g.reverse[k]
}

// Consumers follows reverse edges through other named entities, including nested groups.
func (g *Graph) Consumers(k Key) []Reference {
	seen := map[Key]bool{k: true}
	queue := []Key{k}
	out := []Reference{}
	for len(queue) > 0 {
		next := queue[0]
		queue = queue[1:]
		for _, r := range g.References(next) {
			out = append(out, r)
			for _, member := range g.templates[r.Owner] {
				if !seen[member] {
					seen[member] = true
					queue = append(queue, member)
				}
			}
			if _, ok := g.nodes[r.Owner]; ok && !seen[r.Owner] {
				seen[r.Owner] = true
				queue = append(queue, r.Owner)
			}
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out
}

func (g *Graph) Has(k Key) bool    { _, ok := g.nodes[k]; return ok }
func (g *Graph) Path(k Key) string { return g.nodes[k].path }
func (g *Graph) Opaque(k Key) bool { return len(g.unrecognized(map[string]bool{k.Tag: true})) > 0 }

// Targets returns the unique typed dependencies, including unresolved ones.
func (g *Graph) Targets() []Key {
	keys := make([]Key, 0, len(g.reverse))
	for key := range g.reverse {
		keys = append(keys, key)
	}
	return keys
}
