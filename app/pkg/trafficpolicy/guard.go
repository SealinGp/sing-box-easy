package trafficpolicy

import "fmt"

// guardRules runs under the config manager's write lock. Inserting an unrelated
// rule above an owned block is safe. Splitting, duplicating or editing it is not.
func (s *Service) guardRules(before, after []byte) error {
	state, err := s.load(before)
	if err != nil {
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
