package dependency

import (
	"sort"
	"strings"
)

// Problem kinds are part of the API: the frontend maps each to an explanation.
const (
	ProblemMissing         = "missing"
	ProblemDuplicate       = "duplicate"
	ProblemEmptyGroup      = "empty_group"
	ProblemDefault         = "default_not_member"
	ProblemOrder           = "dns_order"
	ProblemCycle           = "cycle"
	ProblemImplicitDefault = "implicit_default"
	ProblemUnrecognized    = "unrecognized"
	ProblemManaged         = "managed"

	problemLimit = 8
)

// Problem says which setting blocks a change, and which tag is involved.
type Problem struct {
	Kind    string `json:"kind"`
	Where   string `json:"where"`
	Target  Key    `json:"target"`
	Message string `json:"message"`
	// Owner names the node rule or traffic policy that manages the target.
	Owner string `json:"owner,omitempty"`
}

// Places outside config.json that own a tag.
const (
	OwnerNodeRules       = "node_rules"
	OwnerTrafficPolicies = "traffic_policies"
)

func newProblem(kind, where string, target Key, message string) Problem {
	return Problem{Kind: kind, Where: where, Target: target, Message: message}
}

// Managed refuses a change to a tag that another panel feature maintains.
func Managed(where, owner string, target Key, message string) error {
	return NewReviewError([]Problem{{Kind: ProblemManaged, Where: where, Target: target, Message: message, Owner: owner}})
}

func (p Problem) String() string { return p.Where + ": " + p.Message }

// ReviewError carries the problems to the API layer so that the frontend can
// name each setting and link to the page where it is fixed.
type ReviewError struct {
	Problems []Problem
	// More is set when the list was cut short.
	More bool
}

func NewReviewError(problems []Problem) *ReviewError {
	sorted := append([]Problem{}, problems...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].String() < sorted[j].String() })
	if len(sorted) > problemLimit {
		return &ReviewError{Problems: sorted[:problemLimit], More: true}
	}
	return &ReviewError{Problems: sorted}
}

func (e *ReviewError) Error() string {
	messages := make([]string, 0, len(e.Problems)+1)
	for _, p := range e.Problems {
		messages = append(messages, p.String())
	}
	if e.More {
		messages = append(messages, "additional references require review")
	}
	return "dependency review required: " + strings.Join(messages, "; ")
}
