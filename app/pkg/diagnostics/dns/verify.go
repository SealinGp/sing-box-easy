package dns

import (
	"context"
	"strings"
	"sync"

	wire "github.com/miekg/dns"
)

type VerificationAnswer struct {
	Result *LiveResult `json:"result,omitempty"`
	Error  string      `json:"error,omitempty"`
}
type VerificationRow struct {
	Type string              `json:"type"`
	Core VerificationAnswer  `json:"core"`
	LAN  *VerificationAnswer `json:"lan,omitempty"`
}
type ResolverQuery func(context.Context, string, string) (*LiveResult, error)

// Keep failures local to each resolver and record type.
func Verify(ctx context.Context, domain string, core, lan ResolverQuery) []VerificationRow {
	rows := []VerificationRow{{Type: "A"}, {Type: "AAAA"}, {Type: "HTTPS"}}
	var tasks sync.WaitGroup
	query := func(q ResolverQuery, typ string, target *VerificationAnswer) {
		defer tasks.Done()
		result, err := q(ctx, domain, typ)
		if err != nil {
			target.Error = err.Error()
			return
		}
		target.Result = result
	}
	for i := range rows {
		row := &rows[i]
		tasks.Add(1)
		go query(core, row.Type, &row.Core)
		if lan != nil {
			row.LAN = &VerificationAnswer{}
			tasks.Add(1)
			go query(lan, row.Type, row.LAN)
		}
	}
	tasks.Wait()
	return rows
}

func WireQuery(address string) ResolverQuery {
	return func(ctx context.Context, domain, typ string) (*LiveResult, error) {
		req := new(wire.Msg)
		req.SetQuestion(wire.Fqdn(domain), wire.StringToType[typ])
		req.SetEdns0(1232, false)
		client := wire.Client{Timeout: directTimeout}
		msg, elapsed, err := client.ExchangeContext(ctx, req, address)
		if err == nil && msg.Truncated {
			client.Net = "tcp"
			msg, elapsed, err = client.ExchangeContext(ctx, req, address)
		}
		if err != nil {
			return nil, err
		}
		result := &LiveResult{Status: msg.Rcode, ElapsedMS: elapsed.Milliseconds(), Answers: []Answer{}}
		for _, rr := range msg.Answer {
			h := rr.Header()
			result.Answers = append(result.Answers, Answer{Name: strings.TrimSuffix(h.Name, "."), Type: recordTypeName(int(h.Rrtype)), TTL: h.Ttl, Data: strings.TrimSpace(strings.TrimPrefix(rr.String(), h.String()))})
		}
		return result, nil
	}
}
