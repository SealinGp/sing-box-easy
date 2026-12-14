// Package changes plans changes to remote downloads against raw, revisioned JSON.
// Only reviewed fields and references may appear in the public preview.
package changes

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"unicode/utf8"
)

type object = map[string]any

func obj(value any) object {
	o, _ := value.(object)
	return o
}

func items(value any) []any {
	a, _ := value.([]any)
	return a
}

func str(value any) string {
	s, _ := value.(string)
	return s
}

func digest(raw []byte) string { return fmt.Sprintf("%x", sha256.Sum256(raw)) }
func tags(value any) []string {
	if s := str(value); s != "" {
		return []string{s}
	}
	var values []string
	for _, v := range items(value) {
		if s := str(v); s != "" {
			values = append(values, s)
		}
	}
	return values
}

type Client struct {
	Tag    string `json:"tag"`
	Detour string `json:"detour,omitempty"`
}
type Target struct {
	Tag  string `json:"tag"`
	Type string `json:"type"`
	Bare bool   `json:"bare"`
}
type Group struct {
	Source string `json:"source"`
	Count  int    `json:"count"`
}
type Options struct {
	Revision string   `json:"revision"`
	Clients  []Client `json:"clients"`
	Default  string   `json:"default"`
	Targets  []Target `json:"targets"`
	Groups   []Group  `json:"groups"`
}
type graph struct {
	root       object
	sets       []any
	targets    map[string]object
	clients    map[string]object
	references map[string][]string
	options    Options
}

func index(raw []byte) (*graph, error) {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.UseNumber()
	value, err := readValue(d)
	root := obj(value)
	if err != nil || root == nil || !utf8.Valid(raw) || len(bytes.TrimSpace(raw[d.InputOffset():])) != 0 {
		return nil, errors.New("invalid_document")
	}
	route := obj(root["route"])
	g := &graph{root: root, sets: items(route["rule_set"]), targets: map[string]object{}, clients: map[string]object{}, references: map[string][]string{},
		options: Options{Revision: digest(raw), Default: str(route["default_http_client"]), Clients: []Client{}, Targets: []Target{}, Groups: []Group{}}}
	for _, section := range []string{"outbounds", "endpoints"} {
		for _, v := range items(root[section]) {
			o := obj(v)
			tag := str(o["tag"])
			if tag == "" {
				continue
			}
			if g.targets[tag] != nil {
				return nil, errors.New("duplicate_outbound")
			}
			g.targets[tag] = o
			g.options.Targets = append(g.options.Targets, Target{tag, str(o["type"]), bare(o)})
		}
	}
	if v, ok := root["http_clients"]; ok && items(v) == nil {
		return nil, errors.New("invalid_client")
	}
	for i, v := range items(root["http_clients"]) {
		c := obj(v)
		tag := str(c["tag"])
		if tag == "" || g.clients[tag] != nil {
			return nil, errors.New("invalid_client")
		}
		g.clients[tag] = c
		g.options.Clients = append(g.options.Clients, Client{tag, str(c["detour"])})
		if i == 0 && g.options.Default == "" {
			g.options.Default = tag
		}
	}
	counts := map[string]int{}
	for _, v := range g.sets {
		set := obj(v)
		if set["type"] != "remote" {
			continue
		}
		if tag := str(set["download_detour"]); tag != "" {
			counts[tag]++
		}
	}
	for tag, count := range counts {
		g.options.Groups = append(g.options.Groups, Group{tag, count})
	}
	sort.Slice(g.options.Groups, func(i, j int) bool { return g.options.Groups[i].Source < g.options.Groups[j].Source })
	for _, section := range []string{"route", "dns"} {
		g.rules(items(obj(root[section])["rules"]), section+".rules")
	}
	for i, entry := range items(root["inbounds"]) {
		if obj(entry)["type"] != "tun" {
			continue
		}
		for _, key := range []string{"route_address_set", "route_exclude_address_set"} {
			g.addRefs(obj(entry)[key], fmt.Sprintf("inbounds[%d].%s", i, key))
		}
	}
	return g, nil
}

func bare(o object) bool { return o["type"] == "direct" && len(o) == 2 && str(o["tag"]) != "" }

func (g *graph) addRefs(value any, path string) {
	for _, tag := range tags(value) {
		g.references[tag] = append(g.references[tag], path)
	}
}
func (g *graph) rules(rules []any, prefix string) {
	for i, entry := range rules {
		r := obj(entry)
		path := fmt.Sprintf("%s[%d]", prefix, i)
		g.addRefs(r["rule_set"], path+".rule_set")
		g.rules(items(r["rules"]), path+".rules")
	}
}

// Follow every possible member as well as the configured selection. A selector
// can change after a preview and a URL test can choose another node on its own.
func (g *graph) dependencies(from string) ([]string, error) {
	state := map[string]int{}
	var groups []string
	var visit func(string) error
	visit = func(tag string) error {
		if tag == "" {
			return nil
		}
		if state[tag] == 1 {
			return errors.New("cycle")
		}
		if state[tag] == 2 {
			return nil
		}
		node := g.targets[tag]
		if node == nil {
			return errors.New("missing_outbound")
		}
		state[tag] = 1
		if err := visit(str(node["detour"])); err != nil {
			return err
		}
		if node["type"] == "selector" || node["type"] == "urltest" {
			groups = append(groups, tag)
			members := tags(node["outbounds"])
			if len(members) == 0 {
				return errors.New("empty_group")
			}
			fallback := str(node["default"])
			found := fallback == ""
			for _, member := range members {
				found = found || member == fallback
				if err := visit(member); err != nil {
					return err
				}
			}
			if !found {
				return errors.New("missing_outbound")
			}
		}
		state[tag] = 2
		return nil
	}
	err := visit(from)
	return groups, err
}

func explicit(value any) bool {
	return str(value) != "" || len(obj(value)) > 0
}

func (g *graph) checkClients() error {
	if g.options.Default != "" && g.clients[g.options.Default] == nil {
		return errors.New("missing_client")
	}
	check := func(c object) error {
		tag := str(c["detour"])
		if bare(g.targets[tag]) {
			return errors.New("bare_detour")
		}
		_, err := g.dependencies(tag)
		return err
	}
	for _, c := range g.clients {
		if err := check(c); err != nil {
			return err
		}
	}
	for _, entry := range g.sets {
		set := obj(entry)
		if set["type"] != "remote" {
			continue
		}
		client := set["http_client"]
		if str(set["download_detour"]) != "" && explicit(client) {
			return errors.New("conflict")
		}
		if tag := str(client); tag != "" && g.clients[tag] == nil {
			return errors.New("missing_client")
		}
		if err := check(obj(client)); err != nil {
			return err
		}
	}
	return nil
}

// In 1.14 only remote rule sets call DefaultTransport. ACME, realm,
// DERP and dashboard consumers resolve their own options directly.
func (g *graph) inherited() []string {
	var paths []string
	for i, v := range g.sets {
		set := obj(v)
		if set["type"] == "remote" && str(set["download_detour"]) == "" && !explicit(set["http_client"]) {
			paths = append(paths, fmt.Sprintf("route.rule_set[%d]", i))
		}
	}
	return paths
}
