// Package outbounds owns node editing and managed group policies.
package outbounds

import (
	"errors"
	"fmt"

	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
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
				return dependency.Managed(dependency.OwnerNodeRules, group.Name, dependency.Key{Kind: dependency.Outbound, Tag: tag},
					fmt.Sprintf("node rule group %q explicitly uses %q; review this group first", group.Name, tag))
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
			return managedByRule(f.Name)
		}
	}
	for _, g := range groups {
		if _, ok := tags[g.Name]; ok {
			return managedByRule(g.Name)
		}
	}
	return nil
}

func managedByRule(name string) error {
	return dependency.Managed(dependency.OwnerNodeRules, name, dependency.Key{Kind: dependency.Outbound, Tag: name},
		fmt.Sprintf("edit %q in Node rules", name))
}

// mutationError keeps structured refusals intact, so the API can say which
// setting to repair instead of returning a bare message.
func mutationError(err error) error {
	var validation *config.ValidationError
	var review *dependency.ReviewError
	var known *fault.Error
	if errors.As(err, &validation) || errors.As(err, &review) || errors.As(err, &known) {
		return err
	}
	return fault.New(fault.Internal, err.Error())
}
