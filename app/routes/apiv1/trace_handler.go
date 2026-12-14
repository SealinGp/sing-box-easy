package apiv1

import (
	"context"
	"encoding/json"

	"github.com/SealinGp/sing-box-easy/app/pkg/traffic"
	"github.com/cloudwego/hertz/pkg/app"
)

func (h *Handler) TraceConnection(ctx context.Context, c *app.RequestContext) {
	var row traffic.TraceRequest
	if len(c.Request.Body()) > 16384 || json.Unmarshal(c.Request.Body(), &row) != nil || len(row.Host) > 255 || row.Start < 0 {
		respErr(ctx, c, CodeBadRequest, "invalid connection snapshot")
		return
	}
	c.Response.Header.Set("Cache-Control", "no-store")
	respOK(ctx, c, h.trafficServiceModule.Trace(ctx, row, h.serviceController, h.subscriptions))
}
