package nodeshare

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

const peerPath = "/api/v1/node-shares/resolve"

type PeerRequest struct {
	Proof   string   `json:"proof"`
	ID      string   `json:"id"`
	ClaimID string   `json:"claim_id,omitempty"`
	Tags    []string `json:"tags,omitempty"`
}

type PeerResponse struct {
	Nodes  []Summary `json:"nodes,omitempty"`
	Sealed string    `json:"sealed,omitempty"`
}

type transferLink struct {
	endpoint string
	id       string
	key      string
}

func parseLink(link string) (transferLink, error) {
	invalid := fault.New(fault.Input, "nodeShare.invalidLink")
	if len(link) > 4096 {
		return transferLink{}, invalid
	}
	u, err := url.Parse(strings.TrimSpace(link))
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.Path != "/dashboard/inbounds" || u.RawPath != "" || u.RawQuery != "" || u.ForceQuery || !strings.HasPrefix(u.Fragment, "node-share=") {
		return transferLink{}, invalid
	}
	id, key, ok := strings.Cut(strings.TrimPrefix(u.Fragment, "node-share="), ".")
	idBytes, e1 := b64.DecodeString(id)
	keyBytes, e2 := b64.DecodeString(key)
	if !ok || e1 != nil || e2 != nil || len(idBytes) != 24 || len(keyBytes) != 32 {
		return transferLink{}, invalid
	}
	u.Path = peerPath
	u.Fragment = ""
	u.RawFragment = ""
	return transferLink{u.String(), id, key}, nil
}

var peerClient = &http.Client{
	Timeout:       8 * time.Second,
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
}

func (l transferLink) request(ctx context.Context, body PeerRequest) (PeerResponse, error) {
	var result PeerResponse
	body.ID = l.id
	key, _ := b64.DecodeString(l.key)
	digest := sha256.Sum256(key)
	body.Proof = b64.EncodeToString(digest[:])
	raw, err := json.Marshal(body)
	if err != nil {
		return result, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, l.endpoint, bytes.NewReader(raw))
	if err != nil {
		return result, fault.New(fault.Input, "nodeShare.invalidLink")
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := peerClient.Do(req)
	if err != nil {
		return result, fault.New(fault.Unavailable, "nodeShare.unreachable")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return result, fault.New(fault.Unavailable, "nodeShare.unreachable")
	}
	const limit = maxPayload*2 + 4096
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(data) > limit {
		return result, fault.New(fault.Input, "nodeShare.invalidLink")
	}
	var envelope struct {
		Code *int          `json:"code"`
		Data *PeerResponse `json:"data"`
	}
	if json.Unmarshal(data, &envelope) != nil || envelope.Code == nil {
		return result, fault.New(fault.Input, "nodeShare.invalidLink")
	}
	if *envelope.Code != 0 {
		return result, invalidShare()
	}
	if envelope.Data == nil {
		return result, fault.New(fault.Input, "nodeShare.invalidLink")
	}
	return *envelope.Data, nil
}

func FetchPreview(ctx context.Context, link string) ([]Summary, error) {
	l, err := parseLink(link)
	if err != nil {
		return nil, err
	}
	data, err := l.request(ctx, PeerRequest{})
	if err != nil {
		return nil, err
	}
	if len(data.Nodes) == 0 || len(data.Nodes) > maxNodes || data.Sealed != "" {
		return nil, invalidShare()
	}
	seen := make(map[string]bool, len(data.Nodes))
	for _, n := range data.Nodes {
		if _, ok := protocolFields[n.Type]; !ok || n.Tag == "" || seen[n.Tag] || n.Server == "" || n.ServerPort < 1 || n.ServerPort > 65535 {
			return nil, invalidShare()
		}
		seen[n.Tag] = true
	}
	return data.Nodes, nil
}

func FetchClaim(ctx context.Context, link, claimID string, tags []string) ([]clientprofile.Object, error) {
	l, err := parseLink(link)
	if err != nil {
		return nil, err
	}
	if len(claimID) < 16 || len(claimID) > 128 || len(tags) == 0 || len(tags) > maxNodes {
		return nil, fault.New(fault.Input, "nodeShare.invalidSelection")
	}
	data, err := l.request(ctx, PeerRequest{ClaimID: claimID, Tags: tags})
	if err != nil {
		return nil, err
	}
	nodes, err := Open(l.id, l.key, data.Sealed)
	if err != nil {
		return nil, err
	}
	return nodes, ValidateReceived(nodes, tags)
}
