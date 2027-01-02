package outbounds

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/SealinGp/sing-box-easy/app/pkg/logger"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/nodegroup"
	noderules "github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds/rules"
	"go.uber.org/zap"
)

type RulesProvider interface {
	ListFilters() ([]*noderules.Filter, error)
	ListGroups() ([]*noderules.Group, error)
}

type Reconciler struct {
	configManager *config.Manager
	nodeRules     RulesProvider
}

type Changes struct {
	Err    error
	Delete map[string]struct{}
	Add    []config.Outbound
	Update map[string]config.Outbound
}

var errUnchanged = errors.New("outbounds unchanged")

func NewReconciler(cm *config.Manager, rules RulesProvider) *Reconciler {
	return &Reconciler{cm, rules}
}

func collectTags(nodes []config.Outbound) []string {
	tags := make([]string, 0, len(nodes))
	for _, n := range nodes {
		tags = append(tags, n.Tag)
	}
	return tags
}

// applyChanges applies the calculated changes to the configuration.
//
// In addition to the outbound list itself, this also rewrites every
// selector/urltest group outbound so it no longer references tags that were
// deleted, and picks up the new tag for any outbound that was renamed by an
// update (the server endpoint survives but the human-facing tag changed).
// Without this pass, `sing-box check` would still pass but selector groups
// would silently keep dangling tags pointing at gone nodes.
func (au *Reconciler) Apply(ctx context.Context, subID string, build func(*config.SingBoxConfig) Changes) error {
	renameMap := map[string]string{}
	owns := func(tag string) bool { return subID != "" && strings.HasSuffix(tag, " | "+subID) }
	err := au.configManager.ReconcileOutbounds(ctx, owns, renameMap, func(c *config.SingBoxConfig) error {
		changes := build(c)
		if changes.Err != nil {
			return &config.ValidationError{Stage: config.ValidationStagePanelGuard, Err: changes.Err}
		}
		toDelete, toAdd, toUpdate := changes.Delete, changes.Add, changes.Update
		if len(toDelete)+len(toAdd)+len(toUpdate) == 0 {
			return errUnchanged
		}

		// Create new outbounds slice
		newOutbounds := make([]config.Outbound, 0, len(c.Outbounds)+len(toAdd))

		// Tags collected while filtering — needed to scrub stale references
		// from selector/urltest groups after the rebuild.
		deletedTags := make(map[string]struct{})

		// A collision must never silently merge two definitions. Multiple
		// untagged manual outbounds, on the other hand, keep their own slots.
		emitted := map[string]bool{}
		keep := func(node config.Outbound) error {
			if node.Tag != "" && emitted[node.Tag] {
				return &config.ValidationError{Stage: config.ValidationStagePanelGuard, Err: fmt.Errorf("duplicate outbound %q requires review", node.Tag)}
			}
			emitted[node.Tag] = true
			newOutbounds = append(newOutbounds, node)
			return nil
		}
		for _, outbound := range c.Outbounds {
			if _, ok := toDelete[outbound.Tag]; ok {
				deletedTags[outbound.Tag] = struct{}{}
				continue
			}
			if updated, ok := toUpdate[outbound.Tag]; ok {
				if updated.Tag != outbound.Tag {
					renameMap[outbound.Tag] = updated.Tag
				}
				outbound = updated
			}
			if err := keep(outbound); err != nil {
				return err
			}
		}
		for _, outbound := range toAdd {
			if err := keep(outbound); err != nil {
				return err
			}
		}

		if au.nodeRules != nil && len(deletedTags)+len(renameMap) > 0 {
			groups, err := au.nodeRules.ListGroups()
			if err != nil {
				return &config.ValidationError{Stage: config.ValidationStagePanelGuard, Err: err}
			}
			for _, group := range groups {
				for _, tag := range group.ExtraTags {
					if _, removed := deletedTags[tag]; removed || renameMap[tag] != "" {
						return &config.ValidationError{Stage: config.ValidationStagePanelGuard, Err: fmt.Errorf("node rule group %q explicitly uses %q; review this group first", group.Name, tag)}
					}
				}
			}
		}
		// Strip references to deleted tags and rewrite renamed tags inside
		// selector/urltest outbounds. When the Outbound Node Rules engine is
		// active it owns node placement, so we do NOT append new nodes here
		// (addTags=nil); the rebuild below assigns them. Without rules, fall back
		// to the legacy "append into non-group collections" behavior.
		addTags := []string(nil)
		if au.nodeRules == nil {
			addTags = collectTags(toAdd)
		}
		newOutbounds = nodegroup.PruneGroupReferences(newOutbounds, deletedTags, renameMap, addTags)

		// Rules-driven rebuild: reassign every endpoint to its matching Filters
		// and regenerate Filter/Group outbounds from the current rule set. This
		// is a full, deterministic rebuild from (endpoints + rules), so it
		// handles adds/deletes/renames and multiple subscriptions uniformly.
		rebuilt, rerr := au.Rebuild(newOutbounds, subID, c.EndpointTags...)
		if rerr != nil {
			return &config.ValidationError{Stage: config.ValidationStagePanelGuard, Err: fmt.Errorf("cannot verify node rule ownership: %w", rerr)}
		}
		newOutbounds = rebuilt

		// Update the configuration
		c.Outbounds = newOutbounds

		logger.Info("Applied subscription changes",
			zap.String("subscription", subID),
			zap.Int("deleted", len(toDelete)),
			zap.Int("added", len(toAdd)),
			zap.Int("updated", len(toUpdate)),
			zap.Int("group_refs_renamed", len(renameMap)))

		return nil
	})
	if errors.Is(err, errUnchanged) {
		return nil
	}
	return err
}

// Rebuild regenerates the rule-managed Filter/Group outbounds from the
// current rule set and the endpoints present in `outbounds`, then removes empty
// groups and their references. Without a rules provider only cleanup runs;
// the legacy path already handled additions.
func (au *Reconciler) Rebuild(outbounds []config.Outbound, subID string, endpointTags ...string) ([]config.Outbound, error) {
	if au.nodeRules == nil {
		return nodegroup.PruneEmptyGroups(nil, outbounds), nil
	}
	filters, err := au.nodeRules.ListFilters()
	if err != nil {
		return nil, fmt.Errorf("failed to list filters: %w", err)
	}
	groups, err := au.nodeRules.ListGroups()
	if err != nil {
		return nil, fmt.Errorf("failed to list groups: %w", err)
	}

	pool := noderules.NodePool{
		Endpoints: nodegroup.EndpointTags(outbounds),
		OptIn:     nodegroup.OptInTags(outbounds),
	}
	filterSpecs, groupSpecs, _, others := noderules.BuildSpecs(filters, groups, pool)
	rebuilt := nodegroup.BuildGroupOutbounds(outbounds, filterSpecs, groupSpecs, endpointTags...)
	rebuilt = nodegroup.PruneEmptyGroups(outbounds, rebuilt)

	logger.Info("Rebuilt node-rules groups",
		zap.String("subscription", subID),
		zap.Int("endpoints", len(pool.Endpoints)),
		zap.Int("filters", len(filterSpecs)),
		zap.Int("groups", len(groupSpecs)),
		zap.Int("unmatched", len(others)))
	return rebuilt, nil
}
