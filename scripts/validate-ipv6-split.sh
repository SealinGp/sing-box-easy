#!/bin/sh
#
# validate-ipv6-split.sh — verify the "IPv6 direct-only" sing-box policy.
#
# Asserts three things about a running sing-box (>= 1.14):
#   1. a DIRECT domain keeps both A and AAAA, and is reachable over real IPv6
#   2. a PROXIED domain keeps A but has AAAA (and HTTPS/TYPE65) suppressed
#   3. an IPv6 literal is pinned to the direct outbound even when a
#      domain rule would otherwise have sent it to a proxy
#
# Usage:
#   ./validate-ipv6-split.sh [DIRECT_DOMAIN] [PROXY_DOMAIN]
#   ./validate-ipv6-split.sh www.baidu.com www.google.com      # defaults
#
# Options (flags may appear before or after the positional domains):
#   -s HOST[:PORT]  DNS server to query          (default 192.168.9.253)
#   -a URL          Clash API base URL           (default http://192.168.9.253:9095)
#   -k SECRET       Clash API bearer secret      (default none)
#   -l LITERAL      IPv6 literal for the floor test (default: discovered via DoH)
#   -t SECONDS      per-request timeout          (default 10)
#   -n              skip the network tests, DNS assertions only
#   -h              this help
#
# Environment equivalents: SB_DNS, SB_API, SB_SECRET, SB_LITERAL, SB_TIMEOUT
#
# NOTE: sections 3 and 4 need a client with REAL IPv6 connectivity. They are
# skipped, not failed, on a client that has none — `curl -6` on such a host
# silently returns IPv4-mapped addresses (::ffff:a.b.c.d) and would otherwise
# report a false PASS for the direct domain and a false FAIL for the proxied
# one. Run those from an IPv6-capable LAN client, or on the sing-box box.
#
# Exit status: 0 if every non-skipped check passed, 1 otherwise.

set -u

DNS_SERVER=${SB_DNS:-192.168.9.253}
CLASH_API=${SB_API:-http://192.168.9.253:9095}
CLASH_SECRET=${SB_SECRET:-}
V6_LITERAL=${SB_LITERAL:-}
TIMEOUT=${SB_TIMEOUT:-10}
NET_TESTS=1

DIRECT_DOMAIN=""
PROXY_DOMAIN=""

usage() { sed -n '2,/^$/p' "$0" | sed 's/^#\{1,2\} \{0,1\}//'; exit "${1:-0}"; }

# ---------------------------------------------------------------- arg parsing
while [ $# -gt 0 ]; do
	case $1 in
		-s) DNS_SERVER=$2; shift 2 ;;
		-a) CLASH_API=$2; shift 2 ;;
		-k) CLASH_SECRET=$2; shift 2 ;;
		-l) V6_LITERAL=$2; shift 2 ;;
		-t) TIMEOUT=$2; shift 2 ;;
		-n) NET_TESTS=0; shift ;;
		-h|--help) usage 0 ;;
		-*) printf 'unknown option: %s\n\n' "$1" >&2; usage 1 ;;
		*)
			if [ -z "$DIRECT_DOMAIN" ]; then DIRECT_DOMAIN=$1
			elif [ -z "$PROXY_DOMAIN" ]; then PROXY_DOMAIN=$1
			else printf 'unexpected argument: %s\n\n' "$1" >&2; usage 1
			fi
			shift ;;
	esac
done

: "${DIRECT_DOMAIN:=www.baidu.com}"
: "${PROXY_DOMAIN:=www.google.com}"

# ------------------------------------------------------------------ presentation
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
	C_OK=$(printf '\033[32m'); C_NO=$(printf '\033[31m')
	C_SK=$(printf '\033[33m'); C_DIM=$(printf '\033[2m'); C_B=$(printf '\033[1m')
	C_Z=$(printf '\033[0m')
else
	C_OK=; C_NO=; C_SK=; C_DIM=; C_B=; C_Z=
fi

PASS=0; FAIL=0; SKIP=0

section() { printf '\n%s%s%s\n' "$C_B" "$1" "$C_Z"; }
ok()      { PASS=$((PASS+1)); printf '  %sPASS%s  %s\n' "$C_OK" "$C_Z" "$1"; }
no()      { FAIL=$((FAIL+1)); printf '  %sFAIL%s  %s\n' "$C_NO" "$C_Z" "$1"; }
sk()      { SKIP=$((SKIP+1)); printf '  %sSKIP%s  %s\n' "$C_SK" "$C_Z" "$1"; }
note()    { printf '        %s%s%s\n' "$C_DIM" "$1" "$C_Z"; }

have() { command -v "$1" >/dev/null 2>&1; }

for tool in dig curl; do
	have "$tool" || { printf '%s is required but not installed\n' "$tool" >&2; exit 2; }
done

# A global IPv6 source address. Used only to tell "this client cannot test
# IPv6" (SKIP) apart from "sing-box's IPv6 egress is broken" (FAIL).
has_global_ipv6() {
	if have ip; then
		ip -6 addr show scope global 2>/dev/null | grep -q 'inet6' && return 0
	fi
	if have ifconfig; then
		ifconfig 2>/dev/null \
			| sed -n 's/.*inet6 \([0-9a-fA-F:][0-9a-fA-F:]*\).*/\1/p' \
			| grep -qvE '^(fe80|::1)' && return 0
	fi
	return 1
}

is_v4mapped() { case $1 in ::ffff:*|::FFFF:*) return 0 ;; *) return 1 ;; esac; }

# ------------------------------------------------------------------ dns helpers

# dns_query DOMAIN TYPE -> "STATUS COUNT ASKED_TYPE"
# ASKED_TYPE is what dig actually put in the QUESTION section. DiG < 9.16 does
# not know the HTTPS/SVCB type name and silently substitutes A, which would
# otherwise be reported as a config failure.
dns_query() {
	_out=$(dig @"$DNS_SERVER" +noidnout +timeout=3 +tries=2 "$1" "$2" 2>/dev/null)
	_st=$(printf '%s\n' "$_out" | sed -n 's/.*status: \([A-Z]*\).*/\1/p' | head -1)
	_ct=$(printf '%s\n' "$_out" | sed -n 's/.*ANSWER: \([0-9]*\).*/\1/p' | head -1)
	# Anchor on the QUESTION SECTION: dig also echoes the command line as
	# "; <<>> DiG ... www.example.com HTTPS", which would otherwise be read
	# as the asked-for type and defeat the whole check.
	_qt=$(printf '%s\n' "$_out" \
		| awk '/^;; QUESTION SECTION:/ { q = 1; next } q && /^;/ { print $NF; exit }')
	[ -n "$_st" ] || _st=TIMEOUT
	[ -n "$_ct" ] || _ct=0
	[ -n "$_qt" ] || _qt='?'
	printf '%s %s %s\n' "$_st" "$_ct" "$_qt"
}

dns_short() { dig @"$DNS_SERVER" +short +timeout=3 "$1" "$2" 2>/dev/null | head -3 | tr '\n' ' '; }

# label_of TYPE -> human label
label_of() { case $1 in TYPE65) echo 'HTTPS(TYPE65)' ;; *) echo "$1" ;; esac; }

# expect_records DOMAIN TYPE — NOERROR with at least one answer
expect_records() {
	_lbl=$(label_of "$2")
	set -- "$1" "$2" $(dns_query "$1" "$2")
	_d=$1; _t=$2; _st=$3; _ct=$4; _qt=$5
	if [ "$_qt" != "$_t" ]; then
		sk "$_d $_lbl -> dig asked for '$_qt' instead; cannot test"
		note "this dig is too old for that type name; untestable here, not a config fault"
		return
	fi
	if [ "$_st" = NOERROR ] && [ "$_ct" -gt 0 ]; then
		ok "$_d $_lbl -> NOERROR, $_ct answer(s)"
		note "$(dns_short "$_d" "$_t")"
	else
		no "$_d $_lbl -> $_st, $_ct answer(s); expected NOERROR with >0"
	fi
}

# expect_empty DOMAIN TYPE — NOERROR with exactly zero answers
expect_empty() {
	_lbl=$(label_of "$2")
	set -- "$1" "$2" $(dns_query "$1" "$2")
	_d=$1; _t=$2; _st=$3; _ct=$4; _qt=$5
	if [ "$_qt" != "$_t" ]; then
		sk "$_d $_lbl -> dig asked for '$_qt' instead; cannot test"
		note "this dig is too old for that type name; untestable here, not a config fault"
		return
	fi
	if [ "$_st" = NOERROR ] && [ "$_ct" -eq 0 ]; then
		ok "$_d $_lbl -> NOERROR, 0 answers (suppressed)"
	elif [ "$_st" = NXDOMAIN ]; then
		no "$_d $_lbl -> NXDOMAIN; the predefined rcode must be NOERROR, not NXDOMAIN"
	elif [ "$_st" = NOERROR ]; then
		no "$_d $_lbl -> NOERROR with $_ct answer(s); the suppression rule did not match"
		note "$(dns_short "$_d" "$_t")"
	else
		no "$_d $_lbl -> $_st; expected NOERROR with 0 answers"
	fi
}

# ----------------------------------------------------------------- curl helpers

# http_probe -4|-6 DOMAIN -> "rc code peer"
http_probe() {
	_w=$(curl "$1" -s -o /dev/null --max-time "$TIMEOUT" \
		-w '%{http_code} %{remote_ip}' "https://$2" 2>/dev/null)
	_rc=$?
	printf '%s %s\n' "$_rc" "${_w:-000 -}"
}

# forced_probe DOMAIN LITERAL -> "rc code peer"
# --resolve bypasses getaddrinfo entirely, so no IPv4-mapped substitution is
# possible and a success means a genuine IPv6 connection.
forced_probe() {
	_w=$(curl -s -o /dev/null --max-time "$TIMEOUT" --resolve "$1:443:[$2]" \
		-w '%{http_code} %{remote_ip}' "https://$1" 2>/dev/null)
	_rc=$?
	printf '%s %s\n' "$_rc" "${_w:-000 -}"
}

api() {
	if [ -n "$CLASH_SECRET" ]; then
		curl -s --max-time 5 -H "Authorization: Bearer $CLASH_SECRET" "$CLASH_API$1" 2>/dev/null
	else
		curl -s --max-time 5 "$CLASH_API$1" 2>/dev/null
	fi
}

# clash_chain_v6 HOST_REGEX -> "dest|rule|chain" for the first live connection
# whose destination is an IPv6 address. Selecting on the destination family
# matters: an idle IPv4 connection to the same host (a browser tab, or an
# earlier probe in this run) would otherwise be reported as the forced one.
clash_chain_v6() {
	api /connections | jq -r --arg h "$1" '
		.connections[]?
		| select((.metadata.destinationIP // "") | contains(":"))
		| select((.metadata.host // "") | test($h; "i"))
		| "\(.metadata.destinationIP)|\(.rule)|\(.chains | reverse | join(" -> "))"' \
		2>/dev/null | head -1
}

# ------------------------------------------------------------------ banner
printf '%ssing-box IPv6 split validation%s\n' "$C_B" "$C_Z"
note "direct domain : $DIRECT_DOMAIN   (expects A + AAAA, IPv6 reachable)"
note "proxy  domain : $PROXY_DOMAIN   (expects A only, AAAA suppressed)"
note "dns server    : $DNS_SERVER"
note "clash api     : $CLASH_API"

CLIENT_V6=0
has_global_ipv6 && CLIENT_V6=1
if [ "$CLIENT_V6" -eq 1 ]; then
	note "client IPv6   : yes"
else
	note "client IPv6   : NO — sections 3 and 4 will be skipped"
fi

# ================================================================== 1. DNS
section "1. DNS — direct domain keeps IPv6"
expect_records "$DIRECT_DOMAIN" A
expect_records "$DIRECT_DOMAIN" AAAA

section "2. DNS — proxied domain has IPv6 suppressed"
expect_records "$PROXY_DOMAIN" A
expect_empty   "$PROXY_DOMAIN" AAAA
expect_empty   "$PROXY_DOMAIN" TYPE65

# ================================================================== 3. reachability
section "3. Reachability"
DIRECT_V6=$(dig @"$DNS_SERVER" +short +timeout=3 "$DIRECT_DOMAIN" AAAA 2>/dev/null \
	| grep ':' | head -1)

if [ "$NET_TESTS" -eq 0 ]; then
	sk "network tests disabled (-n)"
else
	# 3a — real IPv6 to the direct domain, via a forced literal.
	if [ -z "$DIRECT_V6" ]; then
		sk "$DIRECT_DOMAIN has no AAAA to connect to (see section 1)"
	elif [ "$CLIENT_V6" -eq 0 ]; then
		sk "$DIRECT_DOMAIN over IPv6 — this client has no global IPv6 address"
		note "run from an IPv6-capable LAN client, or on the sing-box box itself"
	else
		set -- $(forced_probe "$DIRECT_DOMAIN" "$DIRECT_V6"); rc=$1; code=$2; peer=$3
		if [ "$rc" -eq 0 ] && [ "$code" -ge 200 ] && [ "$code" -lt 400 ]; then
			ok "$DIRECT_DOMAIN over IPv6 [$DIRECT_V6] -> HTTP $code"
			note "peer $peer"
		else
			no "$DIRECT_DOMAIN over IPv6 [$DIRECT_V6] failed (curl rc=$rc, http=$code)"
			note "direct IPv6 egress is broken, or the client's IPv6 has no route out"
		fi
	fi

	# 3b — IPv4 to the proxied domain.
	set -- $(http_probe -4 "$PROXY_DOMAIN"); rc=$1; code=$2; peer=$3
	if [ "$rc" -eq 0 ] && [ "$code" -ge 200 ] && [ "$code" -lt 400 ]; then
		ok "$PROXY_DOMAIN over IPv4 -> HTTP $code"
		note "peer $peer"
	else
		no "$PROXY_DOMAIN over IPv4 failed (curl rc=$rc, http=$code)"
	fi

	# 3c — the proxied domain must have no IPv6 path at all.
	set -- $(http_probe -6 "$PROXY_DOMAIN"); rc=$1; code=$2; peer=$3
	if [ "$rc" -eq 6 ]; then
		ok "$PROXY_DOMAIN over IPv6 -> unresolvable, as intended"
	elif [ "$rc" -ne 0 ]; then
		ok "$PROXY_DOMAIN over IPv6 -> no connection (curl rc=$rc)"
		note "expected rc=6 (could not resolve); another failure still means no IPv6 path"
	elif is_v4mapped "$peer"; then
		sk "$PROXY_DOMAIN over IPv6 -> got $peer (IPv4-mapped), not a real IPv6 connection"
		note "this client has no IPv6, so curl -6 fell back to IPv4; section 2 is authoritative"
	else
		no "$PROXY_DOMAIN over IPv6 returned HTTP $code via $peer — an AAAA leaked"
		note "the client is likely resolving via DoH or another resolver, not $DNS_SERVER"
	fi
fi

# ================================================================== 4. route floor
section "4. Route floor — IPv6 literal is pinned to direct"
if [ "$NET_TESTS" -eq 0 ]; then
	sk "network tests disabled (-n)"
elif [ "$CLIENT_V6" -eq 0 ]; then
	sk "this client has no global IPv6 address; cannot reach an IPv6 literal"
	note "run from an IPv6-capable LAN client, or on the sing-box box itself"
elif ! have jq; then
	sk "jq not installed; cannot read the Clash API connection chain"
else
	if [ -z "$V6_LITERAL" ]; then
		# The LAN resolvers are all hijacked into sing-box by the
		# protocol=dns route rule, so a plain dig anywhere returns the
		# suppressed answer. DoH is HTTPS and escapes the hijack.
		for doh in "https://cloudflare-dns.com/dns-query" "https://dns.google/resolve"; do
			V6_LITERAL=$(curl -s --max-time 8 -H 'accept: application/dns-json' \
				"$doh?name=$PROXY_DOMAIN&type=AAAA" 2>/dev/null \
				| jq -r '[.Answer[]? | select(.type == 28) | .data] | first // empty' 2>/dev/null)
			[ -n "$V6_LITERAL" ] && break
		done
	fi

	if [ -z "$V6_LITERAL" ]; then
		sk "no IPv6 literal for $PROXY_DOMAIN (DoH lookup failed); pass one with -l"
	elif [ -z "$(api /connections)" ]; then
		sk "Clash API at $CLASH_API is not answering"
	else
		note "forcing $PROXY_DOMAIN to [$V6_LITERAL]"
		curl -s -o /dev/null --max-time 12 \
			--resolve "$PROXY_DOMAIN:443:[$V6_LITERAL]" "https://$PROXY_DOMAIN" &
		probe_pid=$!
		chain=""
		i=0
		while [ $i -lt 8 ]; do
			sleep 1
			chain=$(clash_chain_v6 "$PROXY_DOMAIN")
			[ -n "$chain" ] && break
			i=$((i+1))
		done
		kill "$probe_pid" 2>/dev/null
		wait "$probe_pid" 2>/dev/null

		if [ -z "$chain" ]; then
			sk "no IPv6 connection to $PROXY_DOMAIN appeared in the Clash API within 8s"
			note "the client may have no route to $V6_LITERAL at all"
		else
			dest=$(printf '%s\n' "$chain" | cut -d'|' -f1)
			rule=$(printf '%s\n' "$chain" | cut -d'|' -f2)
			path=$(printf '%s\n' "$chain" | cut -d'|' -f3)
			note "dest  $dest"
			note "rule  $rule"
			note "chain $path"
			case $rule in
				*ip_version=6*)
					ok "matched the ip_version=6 floor rule" ;;
				*)
					no "matched '$rule' instead of the ip_version=6 rule"
					note "move the ip_version rule above the domain/rule_set rules in route.rules" ;;
			esac
		fi
	fi
fi

# ================================================================== summary
section "Summary"
printf '  %s%d passed%s, %s%d failed%s, %s%d skipped%s\n' \
	"$C_OK" "$PASS" "$C_Z" "$C_NO" "$FAIL" "$C_Z" "$C_SK" "$SKIP" "$C_Z"
[ "$FAIL" -eq 0 ] || exit 1
