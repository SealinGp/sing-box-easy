package diagnostics

import (
	"context"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/SealinGp/sing-box-easy/app/pkg/diagnostics/dns"
	"github.com/SealinGp/sing-box-easy/app/pkg/fault"
	"github.com/SealinGp/sing-box-easy/app/pkg/platform/openwrtnet"
	"github.com/SealinGp/sing-box-easy/app/pkg/platform/sysinfo"
)

func (s *Service) coreDNSClient() (*dns.ClashClient, error) {
	settings, err := s.readClashAPISettings()
	if err != nil {
		return nil, err
	}
	return dns.NewClashClientFromValues(settings.ExternalController, settings.Secret)
}

func (s *Service) FlushDNS(ctx context.Context, target string) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	switch target {
	case "core":
		client, err := s.coreDNSClient()
		if err != nil {
			return err
		}
		return client.FlushDNSCache(ctx)
	case "dnsmasq":
		if s.serviceController.SystemType() != sysinfo.SystemOpenWRT {
			return fault.New(fault.Input, "dnsmasq is available on OpenWrt only")
		}
		return openwrtnet.FlushDNSMasq(ctx)
	default:
		return fault.New(fault.Input, "unknown DNS cache")
	}
}

func failedResolver(err error) dns.ResolverQuery {
	return func(context.Context, string, string) (*dns.LiveResult, error) { return nil, err }
}

func (s *Service) VerifyDNS(ctx context.Context, input string) ([]dns.VerificationRow, error) {
	domain, err := dns.NormalizeQueryDomain(input)
	if err != nil {
		return nil, fault.New(fault.Input, err.Error())
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	var core, lan dns.ResolverQuery
	document, err := s.configManager.GetConfigDocument()
	if err != nil {
		return nil, err
	}
	if plan := openwrtnet.DeriveDocumentPlan(document.Raw); plan.NeedsDNSRedirect() {
		host, port, _ := strings.Cut(plan.DNSUpstream(), "#")
		core = dns.WireQuery(net.JoinHostPort(host, port))
	} else if client, err := s.coreDNSClient(); err == nil {
		core = client.QueryContext
	} else {
		core = failedResolver(err)
	}
	if s.serviceController.SystemType() == sysinfo.SystemOpenWRT {
		address, err := openwrtnet.LocalDNSAddress(ctx)
		if err == nil {
			lan = dns.WireQuery(address)
		} else {
			lan = failedResolver(fmt.Errorf("dnsmasq: %w", err))
		}
	}
	return dns.Verify(ctx, domain, core, lan), nil
}
