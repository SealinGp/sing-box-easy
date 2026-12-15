package apiv1

import (
	"context"
	"errors"
	"github.com/SealinGp/sing-box-easy/app/pkg/trafficpolicy"
	"github.com/cloudwego/hertz/pkg/app"
)

func (h *Handler) GetTrafficPolicies(ctx context.Context, c *app.RequestContext) {
	out, err := h.trafficPolicies.Snapshot(ctx)
	if err != nil {
		policyError(ctx, c, err, false)
		return
	}
	respOK(ctx, c, out)
}

func (h *Handler) PlanTrafficPolicies(ctx context.Context, c *app.RequestContext) {
	var cmd trafficpolicy.Command
	if err := c.Bind(&cmd); err != nil {
		respErr(ctx, c, CodeBadRequest, err.Error())
		return
	}
	out, err := h.trafficPolicies.Plan(ctx, cmd)
	if err != nil {
		policyError(ctx, c, err, false)
		return
	}
	respOK(ctx, c, out)
}

func (h *Handler) CommitTrafficPolicies(ctx context.Context, c *app.RequestContext) {
	var cmd trafficpolicy.Command
	if err := c.Bind(&cmd); err != nil {
		respErr(ctx, c, CodeBadRequest, err.Error())
		return
	}
	receipt, err := h.trafficPolicies.CommitWithReceipt(ctx, cmd)
	if err != nil {
		policyError(ctx, c, err, true)
		return
	}
	respOK(ctx, c, receipt)
}

func policyError(ctx context.Context, c *app.RequestContext, err error, commit bool) {
	var reason string
	switch {
	case errors.Is(err, trafficpolicy.ErrRecovery):
		reason = "recovery_required"
	case errors.Is(err, trafficpolicy.ErrRevisionChanged):
		reason = "revision_changed"
	case errors.Is(err, trafficpolicy.ErrCandidateChanged):
		reason = "candidate_changed"
	case errors.Is(err, trafficpolicy.ErrRuleSetChanged):
		reason = "rule_set_changed"
	case errors.Is(err, trafficpolicy.ErrUnsupportedCore):
		reason = "unsupported_core"
	default:
		if commit {
			respondOperationError(ctx, c, err)
		} else {
			respErr(ctx, c, CodeConflict, err.Error())
		}
		return
	}
	resp(ctx, c, CodeConflict, map[string]string{"reason": reason}, err.Error())
}

func (h *Handler) TrafficPolicyImpact(ctx context.Context, c *app.RequestContext) {
	out, err := h.trafficPolicies.ImpactPlan(ctx, c.Request.Body())
	if err != nil {
		respErr(ctx, c, CodeConflict, err.Error())
		return
	}
	respOK(ctx, c, out)
}
