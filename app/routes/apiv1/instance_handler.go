package apiv1

import (
	"context"
	"github.com/SealinGp/sing-box-easy/app/pkg/instance"
	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/cloudwego/hertz/pkg/app"
)

func (h *Handler) instanceService() *instance.Service {
	return &instance.Service{Config: h.configManager, Settings: h.settingsService(), Platform: h.systemType}
}
func (h *Handler) GetInstance(ctx context.Context, c *app.RequestContext) {
	data, err := h.instanceService().Read()
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data.Identity)
}
func (h *Handler) GetInstanceTopology(ctx context.Context, c *app.RequestContext) {
	data, err := h.instanceService().Read()
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}
func (h *Handler) SaveInstance(ctx context.Context, c *app.RequestContext) {
	var p settings.Instance
	if err := c.BindJSON(&p); err != nil {
		respErr(ctx, c, CodeBadRequest, "invalid instance")
		return
	}
	data, err := h.settingsService().SaveInstance(p)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}
func (h *Handler) ListEndpoints(ctx context.Context, c *app.RequestContext) {
	data, err := h.outbounds().ListEndpoints()
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}
func (h *Handler) GetEndpoint(ctx context.Context, c *app.RequestContext) {
	c.Header("Cache-Control", "no-store")
	data, err := h.outbounds().Endpoint(c.Param("tag"))
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}
func (h *Handler) SaveEndpoint(ctx context.Context, c *app.RequestContext) {
	body := c.Request.Body()
	if string(c.Method()) == "DELETE" {
		body = nil
	} else if len(body) == 0 {
		respErr(ctx, c, CodeBadRequest, "empty endpoint")
		return
	}
	data, err := h.outbounds().SaveEndpoint(ctx, c.Param("tag"), body)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, data)
}
