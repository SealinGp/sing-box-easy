package apiv1

import (
	"context"
	"encoding/json"

	"github.com/SealinGp/sing-box-easy/app/pkg/nodeshare"
	"github.com/cloudwego/hertz/pkg/app"
)

func readShareRequest(ctx context.Context, c *app.RequestContext, v any) bool {
	c.Header("Cache-Control", "no-store")
	body := c.Request.Body()
	if len(body) > 128<<10 || json.Unmarshal(body, v) != nil {
		respErr(ctx, c, CodeBadRequest, "nodeShare.invalidSelection")
		return false
	}
	return true
}

func shareResponse[T any](ctx context.Context, c *app.RequestContext, data T, err error) {
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}

func (h *Handler) CreateNodeShare(ctx context.Context, c *app.RequestContext) {
	var req struct {
		Items []nodeshare.Selection `json:"items"`
	}
	if !readShareRequest(ctx, c, &req) {
		return
	}
	ticket, err := h.nodeShares.Create(req.Items)
	shareResponse(ctx, c, ticket, err)
}
func (h *Handler) RevokeNodeShare(ctx context.Context, c *app.RequestContext) {
	shareResponse(ctx, c, true, h.nodeShares.Revoke(c.Param("id")))
}
func (h *Handler) ResolveNodeShare(ctx context.Context, c *app.RequestContext) {
	var req nodeshare.PeerRequest
	if !readShareRequest(ctx, c, &req) {
		return
	}
	data, err := h.nodeShares.Resolve(req)
	shareResponse(ctx, c, data, err)
}
func (h *Handler) PreviewNodeShare(ctx context.Context, c *app.RequestContext) {
	var req struct {
		Link string `json:"link"`
	}
	if !readShareRequest(ctx, c, &req) {
		return
	}
	nodes, err := nodeshare.FetchPreview(ctx, req.Link)
	shareResponse(ctx, c, nodeshare.PeerResponse{Nodes: nodes}, err)
}
func (h *Handler) ImportNodeShare(ctx context.Context, c *app.RequestContext) {
	var req struct {
		Link    string   `json:"link"`
		ClaimID string   `json:"claim_id"`
		Tags    []string `json:"tags"`
	}
	if !readShareRequest(ctx, c, &req) {
		return
	}
	data, err := h.nodeShares.Import(ctx, req.Link, req.ClaimID, req.Tags)
	shareResponse(ctx, c, data, err)
}
