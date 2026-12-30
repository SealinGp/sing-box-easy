package apiv1

import (
	"context"
	"encoding/json"

	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/keygen"
	"github.com/cloudwego/hertz/pkg/app"
)

// GenerateRealityKeyPair creates a key pair, or derives the public key when the
// body carries a private key.
func (h *Handler) GenerateRealityKeyPair(ctx context.Context, c *app.RequestContext) {
	var request struct {
		PrivateKey string `json:"private_key"`
	}
	if body := c.Request.Body(); len(body) > 0 && json.Unmarshal(body, &request) != nil {
		respErr(ctx, c, CodeBadRequest, "invalid request body")
		return
	}
	pair, err := keygen.Reality(request.PrivateKey)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	c.Response.Header.Set("Cache-Control", "no-store")
	respOK(ctx, c, pair)
}

// GenerateTLSCertificate creates a self-signed certificate for a server name.
func (h *Handler) GenerateTLSCertificate(ctx context.Context, c *app.RequestContext) {
	var request struct {
		ServerName string `json:"server_name"`
	}
	if json.Unmarshal(c.Request.Body(), &request) != nil {
		respErr(ctx, c, CodeBadRequest, "invalid request body")
		return
	}
	certificate, err := keygen.SelfSigned(request.ServerName)
	if err != nil {
		respondOperationError(ctx, c, err)
		return
	}
	c.Response.Header.Set("Cache-Control", "no-store")
	respOK(ctx, c, certificate)
}
