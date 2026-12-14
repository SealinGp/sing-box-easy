package dns

import (
	"context"
	"errors"
	"net"
	"testing"

	wire "github.com/miekg/dns"
)

func TestVerifyIncludesWireRecordsEmptyAndNXDomainAlongsideUnavailableCore(t *testing.T) {
	conn, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	ready := make(chan struct{})
	server := wire.Server{PacketConn: conn, NotifyStartedFunc: func() { close(ready) }, Handler: wire.HandlerFunc(func(w wire.ResponseWriter, req *wire.Msg) {
		msg := new(wire.Msg)
		msg.SetReply(req)
		switch req.Question[0].Qtype {
		case wire.TypeA:
			msg.Answer = []wire.RR{&wire.A{Hdr: wire.RR_Header{Name: req.Question[0].Name, Rrtype: wire.TypeA, Class: wire.ClassINET, Ttl: 52}, A: net.IPv4(192, 0, 2, 1)}}
		case wire.TypeHTTPS:
			msg.Rcode = wire.RcodeNameError
		}
		w.WriteMsg(msg)
	})}
	go server.ActivateAndServe()
	<-ready
	defer server.Shutdown()
	core := func(context.Context, string, string) (*LiveResult, error) { return nil, errors.New("core unavailable") }
	rows := Verify(context.Background(), "example.com", core, WireQuery(conn.LocalAddr().String()))
	if len(rows) != 3 {
		t.Fatal(rows)
	}
	for _, row := range rows {
		if row.Core.Error != "core unavailable" || row.LAN.Result == nil {
			t.Fatalf("%+v", row)
		}
	}
	answer := rows[0].LAN.Result.Answers[0]
	if answer.Type != "A" || answer.Data != "192.0.2.1" || answer.TTL != 52 || rows[1].LAN.Result.Status != 0 || len(rows[1].LAN.Result.Answers) != 0 || rows[2].LAN.Result.Status != wire.RcodeNameError {
		t.Fatal(rows)
	}
}
