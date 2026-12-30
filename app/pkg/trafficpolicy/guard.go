package trafficpolicy

import (
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
)

// guardRules runs under the config manager's write lock. Inserting an unrelated
// rule above an owned block is safe. Splitting, duplicating or editing it is not.
func (s *Service) guardRules(before, after []byte) error {
	state, err := s.load(before)
	if err != nil {
		return err
	}
	if err := guardMetadata(state, before, after); err != nil {
		return err
	}
	if len(state.Policies) == 0 {
		return nil
	}
	old, err := decode(before)
	if err != nil {
		return err
	}
	next, err := decode(after)
	if err != nil {
		return err
	}
	for _, p := range state.Policies {
		for _, part := range []struct {
			name  string
			owned []Rule
		}{{"dns", p.DNS}, {"route", p.Route}} {
			if len(part.owned) == 0 {
				continue
			}
			a, b := rules(old, part.name), rules(next, part.name)
			if hash(a) == hash(b) {
				continue
			}
			protected := locate(a, part.owned) >= 0 && locate(b, part.owned) < 0
			if !protected && locate(a, part.owned) < 0 {
				for _, member := range part.owned {
					if locate(a, []Rule{member}) >= 0 && locate(b, []Rule{member}) < 0 {
						protected = true
						break
					}
				}
			}
			if protected {
				return fmt.Errorf("%s: edit managed %s rules in Traffic policies", p.Name, part.name)
			}
		}
	}
	return nil
}

// Metadata-only groups and detached policy settings have no visible rule
// in the config. A removed target must be resolved at its owner first.
func guardMetadata(state State, before, after []byte) error {
	if len(state.Groups)+len(state.Policies) == 0 {
		return nil
	}
	old, err := dependency.Decode(before)
	if err != nil {
		return err
	}
	next, err := dependency.Decode(after)
	if err != nil {
		return err
	}
	a, b := dependency.Index(old), dependency.Index(next)
	owners := metadataOwners(state)
	for _, kind := range []string{dependency.DNS, dependency.Outbound, dependency.Set, dependency.Inbound} {
		for _, tag := range a.Keys(kind) {
			k := dependency.Key{Kind: kind, Tag: tag}
			if refs := owners[k]; !b.Has(k) && len(refs) > 0 {
				return dependency.Managed(dependency.OwnerTrafficPolicies, refs[0], k,
					fmt.Sprintf("%s uses %q; edit it in Traffic policies first", refs[0], tag))
			}
		}
	}
	return nil
}

// Index policy rules once per transaction, even when a refresh removes
// hundreds of endpoints from the same subscription.
func metadataOwners(state State) map[dependency.Key][]string {
	owners := map[dependency.Key][]string{}
	for _, group := range state.Groups {
		for _, server := range group.Servers {
			k := dependency.Key{Kind: dependency.DNS, Tag: server}
			owners[k] = append(owners[k], "DNS group "+group.Name)
		}
	}
	for _, p := range state.Policies {
		keys := map[dependency.Key]bool{}
		add := func(kind string, tags ...string) {
			for _, tag := range tags {
				if tag != "" {
					keys[dependency.Key{Kind: kind, Tag: tag}] = true
				}
			}
		}
		add(dependency.DNS, p.DNSServer)
		add(dependency.Outbound, p.Outbound)
		add(dependency.Set, p.RouteOnlySets...)
		for _, c := range p.Conditions {
			add(c.Kind, c.Values...)
		}
		root := Rule{"dns": Rule{"rules": append([]Rule{p.DNSMatch}, p.DNS...)}, "route": Rule{"rules": p.Route}}
		decoded, _ := dependency.Decode(encoded(root))
		for _, k := range dependency.Index(decoded).Targets() {
			keys[k] = true
		}
		for k := range keys {
			owners[k] = append(owners[k], "Traffic policy "+p.Name)
		}
	}
	return owners
}

// ManagedConsumers is called only from a document transaction.
func (s *Service) ManagedConsumers(raw []byte, kind, tag string) ([]string, error) {
	state, err := s.load(raw)
	if err != nil {
		return nil, err
	}
	return metadataOwners(state)[dependency.Key{Kind: kind, Tag: tag}], nil
}
