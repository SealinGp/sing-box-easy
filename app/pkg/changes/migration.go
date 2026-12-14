package changes

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

var errManual = errors.New("manual_migration")

func migration(raw []byte, req Request) (Preview, []byte, error) {
	p := Preview{Mode: req.Mode, Source: req.Source, Revision: digest(raw)}
	if req.Revision != p.Revision {
		return p, nil, errStale
	}
	doc, err := dependency.Decode(raw)
	if err != nil {
		return p, nil, err
	}
	if req.Name != "" || req.Detour != "" || req.Kind != "" || (req.Source != "store_rdrc" && req.Choice != "") {
		return p, nil, errManual
	}
	switch req.Source {
	case "independent_cache":
		dns := obj(doc["dns"])
		if dns["independent_cache"] == true {
			delete(dns, "independent_cache")
			p.change("dns.independent_cache", "true", "")
		}
	case "store_rdrc":
		cache := obj(obj(doc["experimental"])["cache_file"])
		if cache["enabled"] != true || cache["store_rdrc"] != true {
			return p, nil, errManual
		}
		if err := p.cache(cache, req.Choice); err != nil {
			return p, nil, err
		}
	case "numeric_delay", "duration_delay":
		if err := p.delays(obj(doc["route"])["rules"], "route.rules"); err != nil {
			return p, nil, err
		}
	default:
		return p, nil, errManual
	}
	if len(p.Edits) == 0 {
		return p, nil, errStale
	}
	out, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return p, nil, errors.New("invalid_document")
	}
	p.Candidate = digest(out)
	return p, out, nil
}

// Only vetted scalars go into the public diff. Never include whole rules.
func (p *Preview) change(path, before, after string) {
	p.Edits = append(p.Edits, Edit{Path: path, Before: before, After: after, Tags: []string{}})
}

func (p *Preview) cache(cache object, choice string) error {
	const prefix = "experimental.cache_file."
	switch choice {
	case "preserve": // leave the existing full-cache policy alone
	case "persist":
		if value, ok := cache["store_dns"]; ok {
			if value != true {
				return errManual
			}
		} else {
			cache["store_dns"] = true
			p.change(prefix+"store_dns", "", "true")
		}
	default:
		return errManual
	}
	if timeout, ok := cache["rdrc_timeout"]; ok {
		v := str(timeout)
		if _, err := time.ParseDuration(v); err != nil || len(v) > 64 {
			return errManual
		}
		p.change(prefix+"rdrc_timeout", strconv.Quote(v), "")
		delete(cache, "rdrc_timeout")
	}
	delete(cache, "store_rdrc")
	p.change(prefix+"store_rdrc", "true", "")
	return nil
}

func (p *Preview) delays(rules any, prefix string) error {
	for i, value := range items(rules) {
		rule := obj(value)
		path := fmt.Sprintf("%s[%d]", prefix, i)
		if rule["type"] == "logical" {
			if err := p.delays(rule["rules"], path+".rules"); err != nil {
				return err
			}
		}
		switch rule["action"] {
		case nil, "", "route", "route-options":
		default:
			continue
		}
		const field = "fallback_delay"
		switch v := rule[field].(type) {
		case json.Number:
			if p.Source != "numeric_delay" {
				continue
			}
			ns, err := v.Int64()
			if err != nil || ns < 0 {
				return errManual
			}
			duration := time.Duration(ns).String()
			rule[field] = duration
			p.change(path+"."+field, v.String(), strconv.Quote(duration))
		case string:
			if p.Source != "duration_delay" {
				continue
			}
			d, err := time.ParseDuration(v)
			if err != nil || d < 0 || len(v) > 64 {
				return errManual
			}
			rule[field] = d.Nanoseconds()
			p.change(path+"."+field, strconv.Quote(v), strconv.FormatInt(d.Nanoseconds(), 10))
		}
	}
	return nil
}
