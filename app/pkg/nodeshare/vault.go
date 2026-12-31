// Package nodeshare stores short-lived encrypted client profiles for transfer between panels.
package nodeshare

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/clientprofile"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
)

const (
	ttl        = 10 * time.Minute
	maxShares  = 128
	maxNodes   = 128
	maxPayload = 256 << 10
)

type Summary struct {
	Tag        string `json:"tag"`
	Type       string `json:"type"`
	Server     string `json:"server"`
	ServerPort int    `json:"server_port"`
}

type Ticket struct {
	ID        string    `json:"id"`
	Key       string    `json:"key"`
	ExpiresAt time.Time `json:"expires_at"`
}

type record struct {
	verifier  [32]byte
	expires   time.Time
	summary   []Summary
	sealed    map[string]string
	claim     string
	selection []string
}

type Vault struct {
	mu      sync.Mutex
	records map[string]*record
	now     func() time.Time
}

func NewVault() *Vault {
	return &Vault{records: make(map[string]*record), now: time.Now}
}

var b64 = base64.RawURLEncoding

func randomBytes(size int) []byte {
	data := make([]byte, size)
	rand.Read(data)
	return data
}

func invalidShare() error {
	return fault.New(fault.Missing, "nodeShare.unavailable")
}

func newCipher(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}

func (v *Vault) Create(nodes []clientprofile.Object) (Ticket, error) {
	if len(nodes) == 0 || len(nodes) > maxNodes {
		return Ticket{}, fault.New(fault.Input, "nodeShare.invalidSelection")
	}
	id := b64.EncodeToString(randomBytes(24))
	key := randomBytes(32)
	aead, err := newCipher(key)
	if err != nil {
		return Ticket{}, err
	}
	rec := &record{verifier: sha256.Sum256(key), sealed: make(map[string]string, len(nodes))}
	var size int
	for _, node := range nodes {
		raw, err := json.Marshal(node)
		if err != nil {
			return Ticket{}, err
		}
		size += len(raw)
		if size > maxPayload {
			return Ticket{}, fault.New(fault.Input, "nodeShare.tooLarge")
		}
		var meta Summary
		if err := json.Unmarshal(raw, &meta); err != nil || meta.Tag == "" || meta.Server == "" || meta.Type == "" || meta.ServerPort < 1 || meta.ServerPort > 65535 {
			return Ticket{}, fault.New(fault.Input, "nodeShare.invalidSelection")
		}
		if _, ok := rec.sealed[meta.Tag]; ok {
			return Ticket{}, fault.New(fault.Input, "nodeShare.invalidSelection")
		}
		rec.summary = append(rec.summary, meta)
		rec.sealed[meta.Tag] = b64.EncodeToString(aead.Seal(nil, nil, raw, []byte(id)))
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	now := v.now()
	for k, existing := range v.records {
		if !now.Before(existing.expires) {
			delete(v.records, k)
		}
	}
	if len(v.records) >= maxShares {
		return Ticket{}, fault.New(fault.Unavailable, "nodeShare.busy")
	}
	rec.expires = now.Add(ttl)
	v.records[id] = rec
	return Ticket{ID: id, Key: b64.EncodeToString(key), ExpiresAt: rec.expires}, nil
}

func (v *Vault) lookup(id string) (*record, error) {
	rec := v.records[id]
	if rec == nil || !v.now().Before(rec.expires) {
		delete(v.records, id)
		return nil, invalidShare()
	}
	return rec, nil
}

// The peer sends a verifier derived from the fragment, never the decryption key.
func (v *Vault) authorize(id, proof string) error {
	verifier, err := b64.DecodeString(proof)
	if err != nil {
		return invalidShare()
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	rec, err := v.lookup(id)
	if err != nil || subtle.ConstantTimeCompare(rec.verifier[:], verifier) != 1 {
		return invalidShare()
	}
	return nil
}

func (v *Vault) Preview(id string) ([]Summary, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	rec, err := v.lookup(id)
	if err != nil {
		return nil, err
	}
	if rec.claim != "" {
		return nil, invalidShare()
	}
	return slices.Clone(rec.summary), nil
}

func (v *Vault) Revoke(id string) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	rec, err := v.lookup(id)
	if err != nil {
		return err
	}
	if rec.claim != "" {
		return invalidShare()
	}
	delete(v.records, id)
	return nil
}

func (v *Vault) Claim(id, claimID string, tags []string) (string, error) {
	if len(claimID) < 16 || len(claimID) > 128 || len(tags) == 0 || len(tags) > maxNodes {
		return "", fault.New(fault.Input, "nodeShare.invalidSelection")
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	rec, err := v.lookup(id)
	if err != nil {
		return "", err
	}
	selected := slices.Clone(tags)
	slices.Sort(selected)
	if rec.claim != "" && (rec.claim != claimID || !slices.Equal(rec.selection, selected)) {
		return "", invalidShare()
	}
	payload := make([]string, 0, len(selected))
	for i, tag := range selected {
		item, ok := rec.sealed[tag]
		if !ok || (i > 0 && tag == selected[i-1]) {
			return "", fault.New(fault.Input, "nodeShare.invalidSelection")
		}
		payload = append(payload, item)
	}
	rec.claim, rec.selection = claimID, selected
	return strings.Join(payload, "."), nil
}

func Open(id, key, sealed string) ([]clientprofile.Object, error) {
	rawKey, err := b64.DecodeString(key)
	if err != nil || len(rawKey) != 32 || len(sealed) > maxPayload*2 {
		return nil, invalidShare()
	}
	aead, err := newCipher(rawKey)
	if err != nil {
		return nil, err
	}
	parts := strings.Split(sealed, ".")
	if len(parts) > maxNodes {
		return nil, invalidShare()
	}
	nodes := make([]clientprofile.Object, 0, len(parts))
	for _, part := range parts {
		raw, err := b64.DecodeString(part)
		if err != nil || len(raw) < aead.Overhead() {
			return nil, invalidShare()
		}
		plain, err := aead.Open(nil, nil, raw, []byte(id))
		if err != nil {
			return nil, invalidShare()
		}
		var node clientprofile.Object
		if err = json.Unmarshal(plain, &node); err != nil || node == nil {
			return nil, fmt.Errorf("invalid shared node")
		}
		nodes = append(nodes, node)
	}
	return nodes, nil
}
