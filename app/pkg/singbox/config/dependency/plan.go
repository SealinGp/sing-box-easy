package dependency

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

var indexSuffix = regexp.MustCompile(`\[[0-9]+\]`)

func (g *Graph) validate() {
	// A rule moving down the list does not introduce a second missing
	// reference. Count occurrences independently of their current indices.
	occurrences := map[string]int{}
	for _, r := range g.refs {
		if _, ok := g.nodes[r.Target]; !ok && !g.endpointInbound(r.Target) {
			key := "missing:" + indexSuffix.ReplaceAllString(r.Path, "[]") + ":" + r.Target.Kind + ":" + r.Target.Tag
			occurrences[key]++
			g.issues[fmt.Sprintf("%s:%d", key, occurrences[key])] = newProblem(ProblemMissing, r.Path, r.Target, fmt.Sprintf("missing %s %q", r.Target.Kind, r.Target.Tag))
		}
	}
	state := map[Key]int{}
	var stack []Key
	var visit func(Key)
	visit = func(k Key) {
		if state[k] == 2 {
			return
		}
		if state[k] == 1 {
			for i := len(stack) - 1; i >= 0; i-- {
				x := stack[i]
				g.issues["cycle:"+x.Kind+":"+x.Tag] = newProblem(ProblemCycle, g.nodes[x].path, x, "dependency cycle involving "+x.Tag)
				if x == k {
					break
				}
			}
			return
		}
		state[k] = 1
		stack = append(stack, k)
		for _, target := range g.edges[k] {
			visit(target)
		}
		stack = stack[:len(stack)-1]
		state[k] = 2
	}
	for k := range g.nodes {
		visit(k)
	}
}

func (g *Graph) Keys(kind string) []string {
	var result []string
	for k := range g.nodes {
		if k.Kind == kind {
			result = append(result, k.Tag)
		}
	}
	sort.Strings(result)
	return result
}

// Unrecognized fields are never rewritten by name or by substring. Extension
// keys can contain secrets, so a match reports only the enclosing entry.
func (g *Graph) unrecognized(removed map[string]bool) []Problem {
	if len(removed) == 0 {
		return nil
	}
	found := map[string]Problem{}
	var scan func(any, string, string)
	scan = func(v any, path, entry string) {
		switch value := v.(type) {
		case object:
			for key, child := range value {
				scan(child, path+"."+key, entry)
			}
		case []any:
			for i, child := range value {
				scan(child, fmt.Sprintf("%s[%d]", path, i), entry)
			}
		case string:
			if removed[value] && !g.known[path] {
				found[entry+"\x00"+value] = newProblem(ProblemUnrecognized, entry, Key{Tag: value},
					fmt.Sprintf("an unrecognized field may reference the removed tag %q", value))
			}
		}
	}
	for section, value := range g.root {
		entry := section
		if !knownSections[section] {
			entry = "extension"
		}
		if entries, ok := value.([]any); ok {
			for i, child := range entries {
				scan(child, fmt.Sprintf("%s[%d]", section, i), fmt.Sprintf("%s[%d]", entry, i))
			}
			continue
		}
		nested := obj(value)
		if nested == nil {
			scan(value, section, entry)
			continue
		}
		for key, child := range nested {
			path, inner := section+"."+key, entry
			if nestedSections[path] {
				inner = path
				if entries, ok := child.([]any); ok {
					for i, item := range entries {
						scan(item, fmt.Sprintf("%s[%d]", path, i), fmt.Sprintf("%s[%d]", path, i))
					}
					continue
				}
			}
			scan(child, path, inner)
		}
	}
	problems := make([]Problem, 0, len(found))
	for _, p := range found {
		problems = append(problems, p)
	}
	return problems
}

// Check compares the complete candidate with its base. Pre-existing issues
// remain repairable. Never infer a replacement for a removed implicit final.
func Check(before, after []byte) error {
	return Review(before, after, nil)
}

// Review includes external owners whose dependencies do not appear in JSON.
func Review(before, after []byte, checkRemoved func(map[string]bool) error) error {
	a, err := Decode(before)
	if err != nil {
		return err
	}
	b, err := Decode(after)
	if err != nil {
		return err
	}
	old, next := Index(a), Index(b)
	if err := Compare(old, next, nil); err != nil {
		return err
	}
	if checkRemoved != nil {
		removed := map[string]bool{}
		for k := range old.nodes {
			if k.Kind == Outbound && !next.Has(k) {
				removed[k.Tag] = true
			}
		}
		if len(removed) > 0 {
			return checkRemoved(removed)
		}
	}
	return nil
}

func Compare(a, b *Graph, renamed map[Key]string) error {
	var problems []Problem
	for issue, problem := range b.issues {
		if _, known := a.issues[issue]; !known {
			problems = append(problems, problem)
		}
	}
	removed := map[string]bool{}
	for k := range a.nodes {
		if _, kept := b.nodes[k]; !kept {
			removed[k.Tag] = true
		}
	}
	for _, ref := range a.refs {
		if !ref.Implicit || ref.Owner.Kind != "" {
			continue
		}
		if b.first[ref.Target.Kind] == ref.Target {
			continue
		}
		scope, field, _ := strings.Cut(ref.Path, ".")
		if str(obj(b.root[scope])[field]) != "" || obj(obj(b.root[scope])[field]) != nil {
			continue
		}
		next := b.first[ref.Target.Kind]
		if renamed[ref.Target] != "" && renamed[ref.Target] == next.Tag {
			continue
		}
		if next.Tag != "" || ref.Target.Kind == Outbound || ref.Target.Kind == DNS && len(list(obj(b.root["dns"])["servers"])) > 0 {
			problems = append(problems, newProblem(ProblemImplicitDefault, ref.Path, ref.Target,
				fmt.Sprintf("cannot remove implicit default %s %q without an explicit replacement", ref.Target.Kind, ref.Target.Tag)))
		}
	}
	problems = append(problems, b.unrecognized(removed)...)
	if len(problems) == 0 {
		return nil
	}
	return NewReviewError(problems)
}

// Reconcile rewrites only the references to proven renames. The outbound
// reconciler has already installed the new definitions in their original slots.
func Reconcile(before, after []byte, renamed map[string]string) ([]byte, error) {
	if len(renamed) == 0 {
		return after, nil
	}
	a, err := Decode(before)
	if err != nil {
		return nil, err
	}
	b, err := Decode(after)
	if err != nil {
		return nil, err
	}
	old, next := Index(a), Index(b)
	keys := map[Key]string{}
	for from, to := range renamed {
		k := Key{Outbound, from}
		if _, ok := old.nodes[k]; !ok || old.nodes[Key{Outbound, to}].record != nil || next.nodes[Key{Outbound, to}].record == nil {
			return nil, fmt.Errorf("ambiguous subscription rename for %q", from)
		}
		keys[k] = to
	}
	for _, r := range next.refs {
		if tag := keys[r.Target]; tag != "" && !r.Implicit {
			r.replace(tag)
		}
	}
	// Pin a renamed implicit final to preserve the former route intent.
	if tag := keys[old.first[Outbound]]; tag != "" && str(obj(b["route"])["final"]) == "" {
		if obj(b["route"]) == nil {
			b["route"] = object{}
		}
		obj(b["route"])["final"] = tag
	}
	if err = Compare(old, Index(b), keys); err != nil {
		return nil, err
	}
	return json.MarshalIndent(b, "", "  ")
}

// Rename is a reviewed single-entity operation. Templates and generated
// objects must be edited through their owner, never split implicitly.
func (g *Graph) Rename(k Key, to string) ([]byte, error) {
	def, ok := g.nodes[k]
	_, duplicate := g.issues["duplicate:"+k.Kind+":"+k.Tag]
	if !ok || duplicate || str(def.record["tag"]) != k.Tag || to == "" || strings.TrimSpace(to) != to || strings.ContainsAny(to, "\r\n\t") || len(to) > 200 || g.nodes[Key{k.Kind, to}].record != nil {
		return nil, fmt.Errorf("invalid_rename")
	}
	if problems := g.unrecognized(map[string]bool{k.Tag: true}); len(problems) > 0 {
		return nil, NewReviewError(problems)
	}
	def.record["tag"] = to
	for _, r := range g.References(k) {
		if r.Implicit {
			scope, field, _ := strings.Cut(r.Path, ".")
			if obj(g.root[scope]) == nil {
				g.root[scope] = object{}
			}
			obj(g.root[scope])[field] = to
		} else {
			r.replace(to)
		}
	}
	if err := Compare(g, Index(g.root), map[Key]string{k: to}); err != nil {
		return nil, err
	}
	return json.MarshalIndent(g.root, "", "  ")
}
