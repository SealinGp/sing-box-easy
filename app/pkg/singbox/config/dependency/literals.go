package dependency

import (
	"fmt"
	"strings"
)

// Fields listed here hold addresses, credentials, enums or matcher values and
// never name another entity. Without them, deleting an inbound tagged
// "192.0.2.1" is refused because some other inbound listens on that address.
//
// Keep a field out of these lists when it may name a tag in any core version:
// unlisted fields stay protected. `preferred_by`, for one, names outbounds.

func words(s string) []string { return strings.Fields(s) }

var (
	knownSections = set(`log dns ntp certificate certificate_providers http_clients endpoints
		inbounds outbounds route services experimental network_namespaces`)
	nestedSections = set(`dns.servers dns.rules dns.fakeip route.rules route.rule_set
		experimental.clash_api experimental.cache_file experimental.v2ray_api`)

	entryLiterals = words(`type format engine listen server server_port listen_port network method
		password username user uuid name flow security packet_encoding version
		address local_address bind_interface inet4_bind_address inet6_bind_address
		override_address interface interface_name path url sni hostname stack
		domain_strategy strategy client_subnet congestion_control udp_relay_mode
		private_key private_key_path private_key_passphrase host_key host_key_algorithms
		client_version plugin plugin_opts auth auth_str server_ports hop_interval
		interval idle_timeout update_interval connect_timeout udp_timeout
		network_strategy network_type fallback_network_type inet4_range inet6_range
		route_address route_exclude_address include_interface exclude_interface
		include_package exclude_package include_uid_range exclude_uid_range
		data_directory auth_key control_url executable_path extra_args mode bbr_profile`)
	tlsLiterals = words(`server_name alpn min_version max_version cipher_suites curve_preferences
		certificate certificate_path certificate_public_key_sha256 key key_path
		client_authentication client_certificate client_certificate_path client_key
		client_key_path client_certificate_public_key_sha256 handshake_timeout engine`)
	acmeLiterals = words(`type domain data_directory default_server_name email provider
		account_key key_type profile`)
	ruleLiterals = words(`type mode action network protocol client auth_user query_type method
		domain domain_suffix domain_keyword domain_regex geosite geoip source_geoip
		ip_cidr source_ip_cidr port_range source_port_range process_name process_path
		process_path_regex package_name user clash_mode network_type wifi_ssid wifi_bssid
		source_mac_address source_hostname sniffer strategy override_address
		network_strategy fallback_network_type rcode answer ns extra client_subnet`)
)

func set(s string) map[string]bool {
	out := map[string]bool{}
	for _, word := range words(s) {
		out[word] = true
	}
	return out
}

// fields marks direct string or string-list values as plain data.
func (g *Graph) fields(o object, path string, names []string) {
	for _, name := range names {
		switch value := o[name].(type) {
		case string:
			g.known[path+"."+name] = true
		case []any:
			for i, item := range value {
				if _, ok := item.(string); ok {
					g.known[fmt.Sprintf("%s.%s[%d]", path, name, i)] = true
				}
			}
		}
	}
}

// each visits an object or every object in a list.
func each(v any, path string, visit func(object, string)) {
	if o := obj(v); o != nil {
		visit(o, path)
	}
	for i, item := range list(v) {
		if o := obj(item); o != nil {
			visit(o, fmt.Sprintf("%s[%d]", path, i))
		}
	}
}

func (g *Graph) entryLiterals(o object, path string) {
	g.fields(o, path, entryLiterals)
	each(o["users"], path+".users", func(u object, p string) {
		g.fields(u, p, words("name username password uuid flow auth auth_str"))
	})
	each(o["destinations"], path+".destinations", func(d object, p string) {
		g.fields(d, p, words("name server password"))
	})
	each(o["peers"], path+".peers", func(peer object, p string) {
		g.fields(peer, p, words("address public_key pre_shared_key allowed_ips"))
	})
	each(o["transport"], path+".transport", func(t object, p string) {
		g.fields(t, p, words("type path host method service_name early_data_header_name"))
	})
	each(o["obfs"], path+".obfs", func(v object, p string) { g.fields(v, p, words("type password")) })
	each(o["multiplex"], path+".multiplex", func(v object, p string) { g.fields(v, p, words("protocol")) })
	each(o["handshake"], path+".handshake", func(v object, p string) { g.fields(v, p, words("server")) })
	each(o["fallback"], path+".fallback", func(v object, p string) { g.fields(v, p, words("server")) })
	for host, value := range obj(o["predefined"]) {
		g.fields(object{host: value}, path+".predefined", []string{host})
	}
	// Inline rule sets carry headless rules, which only match traffic.
	g.headless(o["rules"], path+".rules")

	tls, base := obj(o["tls"]), path+".tls"
	g.fields(tls, base, tlsLiterals)
	reality := obj(tls["reality"])
	g.fields(reality, base+".reality", words("private_key public_key short_id max_time_difference"))
	g.fields(obj(reality["handshake"]), base+".reality.handshake", words("server"))
	g.fields(obj(tls["utls"]), base+".utls", words("fingerprint"))
	g.fields(obj(tls["ech"]), base+".ech", words("key key_path config config_path query_server_name"))
	g.fields(obj(tls["acme"]), base+".acme", acmeLiterals)
	g.fields(obj(tls["certificate_provider"]), base+".certificate_provider", acmeLiterals)
}

func (g *Graph) headless(rules any, path string) {
	each(rules, path, func(rule object, p string) {
		g.fields(rule, p, ruleLiterals)
		g.headless(rule["rules"], p+".rules")
	})
}

// literals covers the singleton sections that have no tagged entries.
func (g *Graph) literals() {
	g.fields(obj(g.root["log"]), "log", words("level output"))
	g.fields(obj(g.root["ntp"]), "ntp", words("server interval"))
	g.fields(obj(g.root["dns"]), "dns", words("strategy client_subnet"))
	g.fields(obj(g.root["route"]), "route", words("default_interface default_network_strategy default_network_type default_fallback_network_type"))
	experimental := obj(g.root["experimental"])
	g.fields(obj(experimental["clash_api"]), "experimental.clash_api", words("external_controller external_ui external_ui_download_url secret default_mode access_control_allow_origin"))
	g.fields(obj(experimental["cache_file"]), "experimental.cache_file", words("path cache_id"))
	v2ray := obj(experimental["v2ray_api"])
	g.fields(v2ray, "experimental.v2ray_api", words("listen"))
	g.fields(obj(v2ray["stats"]), "experimental.v2ray_api.stats", words("users"))
}

// endpointInbound reports whether an inbound matcher names an endpoint, which
// accepts connections under its own tag.
func (g *Graph) endpointInbound(k Key) bool {
	return k.Kind == Inbound && strings.HasPrefix(g.nodes[Key{Outbound, k.Tag}].path, "endpoints[")
}
