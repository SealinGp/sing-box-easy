package nodeshare

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPeerPreviewAndSelectedTransfer(t *testing.T) {
	v := NewVault()
	ticket := newTicket(t, v)
	const recipient = "test-recipient-number-one"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RequestURI() != peerPath || r.Method != http.MethodPost || r.Header.Get("Authorization") != "" {
			t.Error("unexpected peer request")
			w.WriteHeader(400)
			return
		}
		var req PeerRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.ID != ticket.ID {
			t.Error("bad request")
			w.WriteHeader(400)
			return
		}
		if err := v.authorize(req.ID, req.Proof); err != nil {
			json.NewEncoder(w).Encode(map[string]any{"code": 2})
			return
		}
		var res PeerResponse
		var err error
		if req.ClaimID == "" {
			res.Nodes, err = v.Preview(req.ID)
		} else {
			res.Sealed, err = v.Claim(req.ID, req.ClaimID, req.Tags)
		}
		if err != nil {
			json.NewEncoder(w).Encode(map[string]any{"code": 2})
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"code": 0, "data": res})
	}))
	defer srv.Close()
	link := srv.URL + "/dashboard/inbounds#node-share=" + ticket.ID + "." + ticket.Key
	ctx := context.Background()
	metas, err := FetchPreview(ctx, link)
	if err != nil || len(metas) != 2 {
		t.Fatal(metas, err)
	}
	nodes, err := FetchClaim(ctx, link, recipient, []string{"two"})
	if err != nil || len(nodes) != 1 || nodes[0]["password"] != "another-field" {
		t.Fatal("selected claim failed", err)
	}
	if _, err := FetchClaim(ctx, link, recipient, []string{"two"}); err != nil {
		t.Fatal(err)
	}
	if _, err := FetchPreview(ctx, link); err == nil {
		t.Fatal("previewed consumed share")
	}
}

func TestRejectAlternateDestinationAndRedirect(t *testing.T) {
	ticket := newTicket(t, NewVault())
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Error("redirect followed") }))
	defer target.Close()
	redirect := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL, http.StatusTemporaryRedirect)
	}))
	defer redirect.Close()
	fragment := "#node-share=" + ticket.ID + "." + ticket.Key
	for _, link := range []string{
		redirect.URL + "/dashboard/inbounds" + fragment,
		target.URL + "/other" + fragment,
		target.URL + "/dashboard/inbounds?api=/other" + fragment,
		"file:///dashboard/inbounds" + fragment,
		"https://user:password@host/dashboard/inbounds" + fragment,
		target.URL + "/dashboard/inbounds#node-share=invalid",
	} {
		if _, err := FetchPreview(context.Background(), link); err == nil {
			t.Fatal("unexpected success")
		}
	}
}
