package apiv1

import (
	"context"
	"github.com/SealinGp/sing-box-easy/app/pkg/settings"
	"github.com/cloudwego/hertz/pkg/app"
)

func (h *Handler) GetDeviceLabels(ctx context.Context, c *app.RequestContext) {
	labels, err := h.settingsService().GetDeviceLabels(ctx)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, labels)
}

func (h *Handler) SetDeviceLabel(ctx context.Context, c *app.RequestContext) {
	var req settings.DeviceLabelCommand
	if err := c.Bind(&req); err != nil {
		respErr(ctx, c, CodeBadRequest, err.Error())
		return
	}
	result, err := h.settingsService().SetDeviceLabel(ctx, req)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	respOK(ctx, c, result)
}
