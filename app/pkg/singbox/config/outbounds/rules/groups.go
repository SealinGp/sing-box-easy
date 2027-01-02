package rules

import (
	"fmt"
	"slices"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules/repo"
	"xorm.io/xorm"
)

func (m *ManagerXORM) CreateGroup(g *Group) (*Group, error) {
	copy := *g
	copy.ID = fmt.Sprintf("group_%d", time.Now().UnixNano())
	return m.writeGroup(&copy, true, false)
}

func (m *ManagerXORM) UpdateGroup(g *Group) (*Group, error) {
	return m.writeGroup(g, false, false)
}

func (m *ManagerXORM) DeleteGroup(id string) error {
	_, err := m.writeGroup(&Group{ID: id}, false, true)
	return err
}

// ExtraTags stores selector references by outbound name. Read, validate and
// rewrite incoming references in the same SQLite transaction as the edit.
func (m *ManagerXORM) writeGroup(g *Group, create, remove bool) (*Group, error) {
	if !remove {
		if err := validateName(g.Name); err != nil {
			return nil, err
		}
	}
	_, err := m.e.Transaction(func(tx *xorm.Session) (any, error) {
		var rows []repo.GroupRule
		if err := tx.Find(&rows); err != nil {
			return nil, err
		}
		old := ""
		for _, row := range rows {
			if row.ID == g.ID {
				old = row.Name
			} else if !remove && row.Name == g.Name {
				return nil, fmt.Errorf("group name %q: %w", g.Name, ErrDuplicateName)
			}
		}
		if !create && old == "" {
			return nil, fmt.Errorf("group %q: %w", g.ID, ErrNotFound)
		}
		edges := map[string][]string{}
		for i := range rows {
			row := &rows[i]
			if row.ID == g.ID {
				continue
			}
			tags, err := unmarshalIDs(row.ExtraTags)
			if err != nil {
				return nil, err
			}
			if old != "" && old != g.Name && slices.Contains(tags, old) {
				tags = rewriteGroupTags(tags, old, g.Name)
				row.ExtraTags, err = marshalIDs(tags)
				if err != nil {
					return nil, err
				}
				if _, err = tx.ID(row.ID).Cols("extra_tags").Update(row); err != nil {
					return nil, err
				}
			}
			edges[row.Name] = tags
		}
		if remove {
			return tx.ID(g.ID).Delete(new(repo.GroupRule))
		}
		// A filter and a selector share the same sing-box tag namespace.
		taken, err := tx.Where("name = ?", g.Name).Exist(new(repo.FilterRule))
		if err != nil {
			return nil, err
		}
		if taken {
			return nil, fmt.Errorf("filter %q: %w", g.Name, ErrDuplicateName)
		}
		edges[g.Name] = g.ExtraTags
		if err := validateGroupGraph(edges); err != nil {
			return nil, err
		}
		ids, err := marshalIDs(g.FilterIDs)
		if err != nil {
			return nil, err
		}
		extras, err := marshalIDs(g.ExtraTags)
		if err != nil {
			return nil, err
		}
		row := &repo.GroupRule{ID: g.ID, Name: g.Name, FilterIDs: ids, ExtraTags: extras, Priority: g.Priority}
		if create {
			return tx.Insert(row)
		}
		return tx.ID(g.ID).Cols("name", "filter_ids", "extra_tags", "priority").Update(row)
	})
	if err != nil || remove {
		return nil, err
	}
	return m.GetGroup(g.ID)
}

func rewriteGroupTags(tags []string, old, next string) []string {
	result := make([]string, 0, len(tags))
	for _, tag := range tags {
		if tag == old {
			tag = next
		}
		if tag != "" {
			result = append(result, tag)
		}
	}
	return result
}

func validateGroupGraph(edges map[string][]string) error {
	visiting, done := map[string]bool{}, map[string]bool{}
	var visit func(string) error
	visit = func(name string) error {
		if visiting[name] {
			return fmt.Errorf("group cycle through %q: %w", name, ErrInvalidInput)
		}
		if done[name] {
			return nil
		}
		visiting[name] = true
		for _, tag := range edges[name] {
			if _, ok := edges[tag]; ok {
				if err := visit(tag); err != nil {
					return err
				}
			}
		}
		delete(visiting, name)
		done[name] = true
		return nil
	}
	for name := range edges {
		if err := visit(name); err != nil {
			return err
		}
	}
	return nil
}
