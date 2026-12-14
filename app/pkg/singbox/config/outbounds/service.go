// Package outbounds owns node editing and managed group policies.
package outbounds

import (
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	noderules "github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules"
)

type Service struct {
	configManager    *config.Manager
	nodeRulesManager *noderules.ManagerXORM
}

func New(cm *config.Manager, rules *noderules.ManagerXORM) *Service {
	s := &Service{configManager: cm, nodeRulesManager: rules}
	if cm != nil && rules != nil {
		cm.SetOutboundGuard(s.guardRemoved)
		cm.SetRepairGuard(s.guardTargets)
	}
	return s
}

func (s *Service) guardRemoved(tags map[string]bool) error {
	return s.guardTargets(func(tag string) bool { return tags[tag] })
}
func (s *Service) guardTargets(missing func(string) bool) error {
	groups, err := s.nodeRulesManager.ListGroups()
	if err != nil {
		return err
	}
	for _, group := range groups {
		for _, tag := range group.ExtraTags {
			if missing(tag) {
				return fmt.Errorf("node rule group %q explicitly uses %q; review this group first", group.Name, tag)
			}
		}
	}
	return nil
}

// Generated selectors and filters must be edited through their owner.
func (s *Service) editable(tags map[string]struct{}) error {
	if s.nodeRulesManager == nil {
		return nil
	}
	filters, err := s.nodeRulesManager.ListFilters()
	if err != nil {
		return err
	}
	groups, err := s.nodeRulesManager.ListGroups()
	if err != nil {
		return err
	}
	for _, f := range filters {
		if _, ok := tags[f.Name]; ok {
			return fmt.Errorf("edit %q in Node rules", f.Name)
		}
	}
	for _, g := range groups {
		if _, ok := tags[g.Name]; ok {
			return fmt.Errorf("edit %q in Node rules", g.Name)
		}
	}
	return nil
}
