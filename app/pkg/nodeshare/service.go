package nodeshare

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config"
	"github.com/SealinGp/sing-box-easy/app/pkg/singbox/config/outbounds"
)

type Selection struct {
	Tag    string `json:"tag"`
	Server string `json:"server"`
	Port   int    `json:"port"`
	User   int    `json:"user"`
}

type receipt struct {
	result  any
	expires time.Time
}
type Service struct {
	importMu  sync.Mutex
	receipts  map[[32]byte]receipt
	vault     *Vault
	manager   *config.Manager
	outbounds *outbounds.Service
}

func New(manager *config.Manager, outbound *outbounds.Service) *Service {
	return &Service{vault: NewVault(), manager: manager, outbounds: outbound, receipts: make(map[[32]byte]receipt)}
}

func (s *Service) Create(items []Selection) (Ticket, error) {
	invalid := fault.New(fault.Input, "nodeShare.invalidSelection")
	if len(items) == 0 || len(items) > maxNodes {
		return Ticket{}, invalid
	}
	raw, ok, err := s.manager.GetConfigSection("inbounds")
	if err != nil {
		return Ticket{}, err
	}
	if !ok {
		return Ticket{}, invalid
	}
	var inbounds []clientprofile.Object
	if err = json.Unmarshal(raw, &inbounds); err != nil {
		return Ticket{}, err
	}
	byTag := map[string]clientprofile.Object{}
	for _, in := range inbounds {
		tag, _ := in["tag"].(string)
		byTag[tag] = in
	}
	nodes := make([]clientprofile.Object, 0, len(items))
	for _, item := range items {
		in := byTag[item.Tag]
		users, _ := in["users"].([]any)
		if in == nil || item.User < 0 || (len(users) > 0 && item.User >= len(users)) || (len(users) == 0 && item.User != 0) || item.Port < 1 || item.Port > 65535 || strings.ContainsAny(item.Server, "?#@") {
			return Ticket{}, invalid
		}
		profile, err := clientprofile.Generate(clientprofile.Request{Inbound: in, Server: item.Server, User: item.User})
		if err != nil {
			return Ticket{}, fault.New(fault.Input, err.Error())
		}
		profile.Node["server_port"] = item.Port
		nodes = append(nodes, profile.Node)
	}
	return s.vault.Create(nodes)
}

func (s *Service) Revoke(id string) error { return s.vault.Revoke(id) }

func (s *Service) Resolve(req PeerRequest) (PeerResponse, error) {
	if err := s.vault.authorize(req.ID, req.Proof); err != nil {
		return PeerResponse{}, err
	}
	if req.ClaimID == "" && len(req.Tags) == 0 {
		nodes, err := s.vault.Preview(req.ID)
		return PeerResponse{Nodes: nodes}, err
	}
	sealed, err := s.vault.Claim(req.ID, req.ClaimID, req.Tags)
	return PeerResponse{Sealed: sealed}, err
}

func (s *Service) Import(ctx context.Context, link, claimID string, tags []string) (any, error) {
	selection := slices.Clone(tags)
	slices.Sort(selection)
	identity, _ := json.Marshal([]any{link, claimID, selection})
	key := sha256.Sum256(identity)
	s.importMu.Lock()
	previous, found := s.receipts[key]
	s.importMu.Unlock()
	if found && time.Now().Before(previous.expires) {
		return previous.result, nil
	}
	nodes, err := FetchClaim(ctx, link, claimID, tags)
	if err != nil {
		return nil, err
	}
	body, err := json.Marshal(map[string]any{"outbounds": nodes})
	if err != nil {
		return nil, err
	}
	s.importMu.Lock()
	defer s.importMu.Unlock()
	now := time.Now()
	for id, r := range s.receipts {
		if !now.Before(r.expires) {
			delete(s.receipts, id)
		}
	}
	if r, ok := s.receipts[key]; ok {
		return r.result, nil
	}
	result, err := s.outbounds.AddOutboundsBatch(ctx, body)
	if err != nil {
		return nil, err
	}
	if len(s.receipts) >= maxShares*4 {
		var oldest [32]byte
		var expiry time.Time
		for id, r := range s.receipts {
			if expiry.IsZero() || r.expires.Before(expiry) {
				oldest, expiry = id, r.expires
			}
		}
		delete(s.receipts, oldest)
	}
	s.receipts[key] = receipt{result, now.Add(ttl)}
	return result, nil
}
