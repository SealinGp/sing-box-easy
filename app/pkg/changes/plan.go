package changes

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

type Request struct {
	Choice   string `json:"choice,omitempty"`
	Kind     string `json:"kind"`
	Revision string `json:"revision"`
	Mode     string `json:"mode"` // inline, create, existing, client (create only), rename, migration
	Source   string `json:"source"`
	Name     string `json:"name"`
	Detour   string `json:"detour"`
}
type Edit struct {
	Before    string   `json:"before,omitempty"`
	After     string   `json:"after,omitempty"`
	Path      string   `json:"path"`
	Tags      []string `json:"tags"`
	Consumers []string `json:"consumers,omitempty"`
}
type Preview struct {
	Manual     bool              `json:"manual,omitempty"`
	Kind       string            `json:"kind,omitempty"`
	Name       string            `json:"name,omitempty"`
	ID         string            `json:"id,omitempty"`
	Revision   string            `json:"revision"`
	Candidate  string            `json:"candidate"`
	Version    string            `json:"version"`
	Expires    int64             `json:"expires,omitempty"`
	Mode       string            `json:"mode"`
	Source     string            `json:"source,omitempty"`
	Client     Client            `json:"client"`
	Edits      []Edit            `json:"edits"`
	NewDefault bool              `json:"new_default"`
	Inherited  []string          `json:"inherited,omitempty"`
	Groups     []string          `json:"groups,omitempty"`
	Selected   map[string]string `json:"selected,omitempty"`
	Warnings   int               `json:"warnings"`
}

func build(raw []byte, req Request) (Preview, []byte, error) {
	p := Preview{Revision: digest(raw), Mode: req.Mode, Source: req.Source, Edits: []Edit{}}
	if req.Revision != p.Revision {
		return p, nil, errStale
	}
	g, err := index(raw)
	if err != nil {
		return p, nil, err
	}
	if err = g.checkClients(); err != nil {
		return p, nil, err
	}
	client := Client{Tag: strings.TrimSpace(req.Name), Detour: req.Detour}
	if req.Mode != "client" {
		if req.Source == "" || g.targets[req.Source] == nil {
			return p, nil, errors.New("missing_outbound")
		}
		client.Detour = req.Source
		if bare(g.targets[req.Source]) {
			client.Detour = ""
		}
		for i, entry := range g.sets {
			set := obj(entry)
			if set["type"] != "remote" || str(set["download_detour"]) != req.Source {
				continue
			}
			e := Edit{Path: fmt.Sprintf("route.rule_set[%d]", i), Tags: tags(set["tag"])}
			if len(e.Tags) == 0 {
				return p, nil, errors.New("invalid_definition")
			}
			for _, tag := range e.Tags {
				e.Consumers = append(e.Consumers, g.references[tag]...)
			}
			p.Edits = append(p.Edits, e)
		}
		if len(p.Edits) == 0 {
			p.Candidate = p.Revision
			return p, raw, nil
		}
	}
	p.Groups, err = g.dependencies(client.Detour)
	if err != nil {
		return p, nil, err
	}
	if bare(g.targets[client.Detour]) {
		return p, nil, errors.New("bare_detour")
	}
	options := object{"engine": "go"}
	if client.Detour != "" {
		options["detour"] = client.Detour
	}
	var value any = client.Tag
	if req.Mode != "inline" && (client.Tag == "" || len(client.Tag) > 128 || strings.ContainsAny(client.Tag, "\r\n\t")) {
		return p, nil, errors.New("invalid_client")
	}
	switch req.Mode {
	case "inline":
		client.Tag = ""
		value = options
	case "existing":
		c := g.clients[client.Tag]
		if c == nil {
			return p, nil, errors.New("missing_client")
		}
		if str(c["detour"]) != client.Detour {
			return p, nil, errors.New("route_mismatch")
		}
	case "create", "client":
		if g.clients[client.Tag] != nil {
			return p, nil, errors.New("client_taken")
		}
		if g.options.Default == "" {
			p.NewDefault = true
			p.Inherited = g.inherited()
		}
		options["tag"] = client.Tag
		g.root["http_clients"] = append(items(g.root["http_clients"]), options)
	default:
		return p, nil, errors.New("invalid_mode")
	}
	p.Client = client
	if req.Mode != "client" {
		for _, entry := range g.sets {
			set := obj(entry)
			if set["type"] == "remote" && str(set["download_detour"]) == req.Source {
				delete(set, "download_detour")
				set["http_client"] = value
			}
		}
	}
	out, err := json.MarshalIndent(g.root, "", "  ")
	if err != nil {
		return p, nil, errors.New("invalid_document")
	}
	p.Candidate = digest(out)
	return p, out, nil
}
