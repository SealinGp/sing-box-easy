package apiv1

import (
	"context"
	"encoding/json"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/changes"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/dependency"
	"github.com/cloudwego/hertz/pkg/app"
)

// Only known codes cross this boundary. Validation, filesystem and controller
// errors may include complete URLs or local paths.
func changeResponse(ctx context.Context, c *app.RequestContext, data any, err error) {
	if err == nil {
		respOK(ctx, c, data)
		return
	}
	code := err.Error()
	switch code {
	case "manual_migration", "managed", "invalid_rename", "opaque_reference", "invalid_document", "duplicate_outbound", "invalid_client", "missing_client", "conflict", "cycle", "missing_outbound", "empty_group", "bare_detour", "invalid_definition", "client_taken", "route_mismatch", "invalid_mode", "unsupported", "too_many_plans", "stale", "runtime_changed", "confirm_default", "journal_failed", "backup_failed", "save_failed", "validation_failed", "unsafe_backup":
	default:
		code = "unavailable"
	}
	respErr(ctx, c, CodeConflict, code)
}

func (h *Handler) DownloadOptions(ctx context.Context, c *app.RequestContext) {
	user, _ := GetCurrentUser(c)
	options, err := h.changes.Options()
	changeResponse(ctx, c, struct {
		changes.Options
		CanWrite bool `json:"can_write"`
	}{options, user.Role == "admin"}, err)
}

func (h *Handler) PlanChange(ctx context.Context, c *app.RequestContext) {
	user, _ := GetCurrentUser(c)
	var request changes.Request
	if json.Unmarshal(c.Request.Body(), &request) != nil {
		respErr(ctx, c, CodeBadRequest, "invalid_request")
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	result, err := h.changes.Preview(ctx, user.ID, request)
	changeResponse(ctx, c, result, err)
}

func (h *Handler) CommitChange(ctx context.Context, c *app.RequestContext) {
	user, _ := GetCurrentUser(c)
	var request struct {
		Accept bool `json:"accept_default"`
	}
	if json.Unmarshal(c.Request.Body(), &request) != nil {
		respErr(ctx, c, CodeBadRequest, "invalid_request")
		return
	}
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	result, err := h.changes.Commit(ctx, user.ID, c.Param("id"), request.Accept)
	changeResponse(ctx, c, result, err)
}

func (h *Handler) ActivateChange(ctx context.Context, c *app.RequestContext) {
	user, _ := GetCurrentUser(c)
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	result, err := h.changes.Activate(ctx, user.ID, c.Param("id"))
	changeResponse(ctx, c, result, err)
}

func (h *Handler) CurrentChange(ctx context.Context, c *app.RequestContext) {
	user, _ := GetCurrentUser(c)
	result, err := h.changes.Current(ctx, user.ID)
	changeResponse(ctx, c, result, err)
}

func (h *Handler) ChangeImpact(ctx context.Context, c *app.RequestContext) {
	var k dependency.Key
	if json.Unmarshal(c.Request.Body(), &k) != nil {
		respErr(ctx, c, CodeBadRequest, "invalid_request")
		return
	}
	impact, err := h.changes.Impact(ctx, k)
	changeResponse(ctx, c, impact, err)
}

func (h *Handler) ChangeRevisions(ctx context.Context, c *app.RequestContext) {
	respOK(ctx, c, h.serviceController.Revisions(0))
}
