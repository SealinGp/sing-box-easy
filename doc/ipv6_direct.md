# IPv6 direct-only routing (sing-box 1.14)

Reference for the policy applied to `bin/2.json` (deployed at `192.168.9.253`,
sing-box v1.14.0):

- **DNS returns both A and AAAA, preferring IPv4** for names that exit directly.
- **Only the `direct` outbound carries IPv6.** Every other outbound type
  (`urltest`, `selector`, `shadowsocks`, `vless`, `hysteria2`, `anytls`, …) is
  assumed to have no IPv6 upstream, so no IPv6 destination is ever handed to one.

Line references are to `github.com/sagernet/sing-box` at the 1.14 line.

---

## 1. Why this needs doing at all

The failure is not visible in the config; it emerges from four separate
behaviours interacting.

### 1.1 `dns.strategy: prefer_ipv4` does NOT suppress AAAA

`dns/client.go:314`:

```go
if question.Qtype == dns.TypeA && options.Strategy == C.DomainStrategyIPv6Only ||
   question.Qtype == dns.TypeAAAA && options.Strategy == C.DomainStrategyIPv4Only {
    return nil, FixedResponseStatus(message, dns.RcodeSuccess), exchangeDone, nil
}
```

Only `ipv4_only` / `ipv6_only` drop a query type. `prefer_ipv4` is consumed by
`sortAddresses` (`dns/client.go:561`), which is reached **only** from `Lookup` —
sing-box resolving a name for itself — never from a client `Exchange`.

Consequence: `"strategy": "prefer_ipv4"` already satisfies the first goal. Clients
receive A and AAAA; sing-box's own resolution (e.g. the `direct` outbound dialling
a domain) tries IPv4 first. This is also why `dig www.baidu.com AAAA` kept
answering.

### 1.2 Sniffing does not replace an IP destination with the domain

`route/route.go:753`:

```go
if action.OverrideDestination && M.IsDomainName(metadata.Domain) {
    metadata.Destination = M.Socksaddr{Fqdn: metadata.Domain, ...}
}
```

`override_destination` defaults to false and is not set. So a client that
connected to an IPv6 literal keeps that literal all the way into the outbound.
Sniffing only populates `metadata.Domain` — enough for `geosite-*` rules to
match, and then hand a raw IPv6 literal to a vless/hysteria2 server.

### 1.3 `metadata.IPVersion` is derived before any rule runs

`route/route.go:584`:

```go
if metadata.Destination.IsIPv4() { metadata.IPVersion = 4 }
else if metadata.Destination.IsIPv6() { metadata.IPVersion = 6 }
```

`route/rule/rule_item_ipversion.go:17`:

```go
return metadata.IPVersion != 0 && metadata.IPVersion == 6 == r.isIPv6 ||
    metadata.Destination.IsIP() && metadata.Destination.IsIPv6() == r.isIPv6
```

The matcher requires an **IP** destination. A domain destination (from
`mixed-in`, or a FakeIP rewrite) has `IPVersion == 0` and never matches — correct,
because a domain sent through a proxy is resolved by the proxy server, not here.

### 1.4 There is no per-outbound IPv6 switch in 1.14

`option/outbound.go`:

```go
DomainStrategy DomainStrategy `json:"n,omitempty" schema:"omit"`
```

The old per-outbound `domain_strategy` was renamed to the internal `n` and
deprecated (`docs/migration.md`, "Migrate outbound domain n option to domain
resolver").

> **Therefore the fix lives in `route.rules` and `dns.rules`, never in `outbounds`.**

### 1.5 The concrete breakage

`www.baidu.com` is *not* the problem case — it is in `geosite-cn`, which already
routes to `➡️ 直连`, so IPv6 to Baidu works either way.

The reverse case breaks:

1. Client asks for `www.google.com AAAA`; the `proxy_ruleset_*` DNS rules send it
   to `GoogleDoT`/`dns_google`; a real AAAA returns (`prefer_ipv4` does not stop it).
2. Client connects to `2404:6800:...:443`.
3. `sniff` recovers `www.google.com`; the `geosite-google` route rule matches →
   outbound `Google` (a selector over vless/hysteria2 nodes).
4. sing-box encodes the IPv6 literal into the vless request. The node has no IPv6
   upstream → the connection dies.

---

## 2. The two-layer fix

### Layer A — `route.rules`: IPv6 literals only ever exit `direct`

One rule, inserted **after** the two `hijack-dns` rules (index 4) and **before**
the `clash_mode` rules:

```json
{
  "ip_version": 6,
  "outbound": "➡️ 直连"
}
```

Placement reasoning:

- **After** both `hijack-dns` rules — otherwise a client doing DNS to an IPv6
  resolver is routed direct instead of hijacked into the DNS stack.
- **After** the `ip_cidr` rule carrying `fc00::/7`, `fe80::/10` — no behavioural
  difference (both go direct), but keeps the LAN rule authoritative.
- **Before** `clash_mode: global` — global mode asks for everything through a
  proxy, but a proxy cannot carry IPv6 at all, so an IPv6 literal there is a
  guaranteed failure. The floor must win.
- **Before** every `rule_set` / `domain_suffix` → proxy rule. This is the point.

`route.final` is already `➡️ 直连`, so this rule only does work for the ~20 rules
above it.

### Layer B — `dns.rules`: no AAAA for names intended to be proxied

Layer A alone converts a *proxy* failure into a *direct* failure — Google over
IPv6 direct from a CN line is still blocked. The correct fix is to never hand the
client an AAAA for a proxied name, so it falls back to A and the existing
domain rules work.

Inserted as **DNS rule index 1**, after the `dns_lan` hosts rule and before every
`evaluate` rule:

```json
{
  "type": "logical",
  "mode": "and",
  "rules": [
    { "query_type": ["AAAA", "HTTPS"] },
    {
      "rule_set": [
        "geosite-google", "sea-rulesets-proxy", "sea-rulesets-amazon",
        "sea-rulesets-claude", "sea-rulesets-ai", "sea-rulesets-asia",
        "geosite-chat", "geosite-geolocation-!cn", "geosite-apple",
        "geosite-microsoft", "geosite-github", "geosite-telegram",
        "geosite-onedrive", "geosite-tiktok", "geosite-youtube",
        "geosite-netflix"
      ]
    }
  ],
  "action": "predefined",
  "rcode": "NOERROR"
}
```

Read as: *if this query asks for AAAA or HTTPS **and** the name belongs to any of
these 16 rule-sets, answer immediately with an empty NOERROR and stop.*

---

## 3. The DNS rule, key by key

### `"type": "logical"`

Selects `option.LogicalDNSRule` (`option/rule_dns.go:237`):

```go
type RawLogicalDNSRule struct {
	Mode   string    `json:"mode" enum:"and,or"`
	Rules  []DNSRule `json:"rules,omitempty"`
	Invert bool      `json:"invert,omitempty"`
}
```

A flat default rule ANDs its own fields, so `{"query_type": [...], "rule_set":
[...]}` would also work. The logical wrapper is preferred because it keeps the two
conditions independently editable, and it is the only shape that lets you `invert`
one half — a flat rule's `invert` flips the *whole* match.

### `"mode": "and"`

`route/rule/rule_abstract.go:210` — short-circuiting AND over sub-rules, with
`ResetRuleCache()` between them and a `snapshot`/`restore` pair around the loop.
Sub-rule evaluation is side-effect-free, so their order is a performance choice,
not a semantic one.

### `"rules"` — matchers only

Action keys are forbidden at depth ≥ 1. `option/rule_nested.go:33` installs
`rejectNestedDNSRuleAction`, which fails the config with *"DNS rule action is not
supported in nested rules"*. The action belongs to the outer object.

**`{"query_type": ["AAAA", "HTTPS"]}`** — `route/rule/rule_item_query_type.go:31`:

```go
func (r *QueryTypeItem) Match(metadata *adapter.InboundContext) bool {
	if metadata.QueryType == 0 { return false }
	return r.typeMap[metadata.QueryType]
}
```

The `QueryType == 0` guard means this returns false for anything that is not a real
DNS question. Names resolve through miekg/dns `StringToType` (`option/types.go:149`):
`AAAA` → 28, `HTTPS` → 65. Numbers work too.

`HTTPS` is included because an HTTPS/SVCB record carries an `ipv6hint` that
browsers connect on. sing-box itself treats it as an IPv6 leak path —
`dns/client.go:701` strips `SVCB_IPV6HINT` under `ipv4_only`. Since this rule does
not use `strategy`, nothing strips it, so the whole record is suppressed instead.
Tradeoff: no ECH config and no HTTP/3 hint for these names.

**`{"rule_set": [...]}`** — matched against the **queried name**, not an IP (there is
no destination address yet). Only domain-carrying sets do anything; a `geoip-*` set
would be dead weight, which is why none are listed. A list is OR'd.

The 16 names are the union of every rule-set in `route.rules` that resolves to a
proxy outbound. **That union is the contract** — it must mirror the route table, or
a proxied name keeps its AAAA.

### `"action": "predefined"` + `"rcode": "NOERROR"`

`route/rule/rule_action.go:632`:

```go
func (r *RuleActionPredefined) Response(request *dns.Msg) *dns.Msg {
	return &dns.Msg{
		MsgHdr: dns.MsgHdr{ Id: request.Id, Response: true, Authoritative: true,
			RecursionDesired: true, RecursionAvailable: true, Rcode: r.Rcode },
		Question: request.Question,
		Answer:   rewriteRecords(r.Answer, request.Question[0]),
		...
	}
}
```

No `answer` is supplied, so `Answer` is nil → NOERROR with zero records. That is the
DNS-correct "no address of this family". **NXDOMAIN would be wrong** — it claims the
*name* does not exist, and a client caching that would then fail the A lookup too.
`"NOERROR"` parses via `dns.StringToRcode` (`option/dns_record.go`); `0` is equivalent.

It is **terminal** — `dns/router.go:362`:

```go
case *R.RuleActionPredefined:
    return nil, currentRule, currentRuleIndex
```

No transport is selected, rule walking stops, nothing goes upstream. Hence placing it
above the `evaluate`/`respond` race rules costs zero round-trips.

### Trace

| query | `query_type` | `rule_set` | AND | result |
|---|---|---|---|---|
| `www.google.com AAAA` | 28 ∈ map → true | ∈ `geosite-google` → true | matched | NOERROR / 0 answers, terminal |
| `www.baidu.com AAAA` | 28 ∈ map → true | ∈ none of the 16 → false | no match | falls through to the `cn_*` race, real AAAA returns |

---

## 4. Two things that will bite

### `strategy` is not an option here

The obvious alternative — `"action": "route-options", "strategy": "ipv4_only"` — is
deprecated in 1.14 (`docs/configuration/dns/rule_action.md:104`, removal in 1.16)
**and mutually exclusive with `query_type`**. `dns/router.go:1443`:

```go
if flags.disabled && flags.neededFromStrategy {
    return false, flags, E.New(deprecated.OptionLegacyDNSRuleStrategy.MessageWithLink())
}
```

`query_type` or `ip_version` anywhere sets `disabled` (`dns/router.go:1417`); a
rule-action `strategy` anywhere sets `neededFromStrategy`. Together they are a
**hard startup error**, not a warning. `bin/2.json` already uses `evaluate`/`respond`
throughout, so `disabled` is already true — adding any `strategy` now breaks startup.

Top-level `dns.strategy` is unaffected and stays `prefer_ipv4`.

### Ordering

Inside `rules` the order is free. In `dns.rules` it is not: the rule is terminal, so it
must sit **above** the `evaluate` rules to be useful, and **below** the `dns_lan` hosts
rule so LAN names stay untouched.

---

## 5. What was deliberately left alone

- `inbounds[0]` already has `fdfe:dcba:9876::1/126` with `auto_route` — without it,
  Layer A would never see an IPv6 packet.
- `dns.strategy: prefer_ipv4` stays; it makes the direct outbound dial IPv4 first
  when it resolves a domain itself.
- `geoip-*` rule-sets stay out of the DNS rule (see §3).

---

## 6. Validation

### Script

`scripts/validate-ipv6-split.sh` — POSIX `sh`, needs `dig` + `curl` (and `jq` for §4).

```bash
./scripts/validate-ipv6-split.sh                              # www.baidu.com + www.google.com
./scripts/validate-ipv6-split.sh www.qq.com www.youtube.com   # swap either domain
./scripts/validate-ipv6-split.sh -s 192.168.9.253 -a http://192.168.9.253:9095
./scripts/validate-ipv6-split.sh -n                           # DNS assertions only
```

Flags: `-s` DNS server, `-a` Clash API, `-k` bearer secret, `-l` IPv6 literal for the
floor test, `-t` timeout, `-n` skip network tests. Env equivalents `SB_DNS`, `SB_API`,
`SB_SECRET`, `SB_LITERAL`, `SB_TIMEOUT`. Exits 1 on any failure.

| § | Check | Passes when |
|---|---|---|
| 1 | direct domain `A`, `AAAA` | NOERROR, >0 answers |
| 2 | proxy domain `A` | NOERROR, >0 answers |
| 2 | proxy domain `AAAA`, `TYPE65` | NOERROR, **exactly 0** answers |
| 3a | direct domain forced to its own AAAA literal | 2xx/3xx — real IPv6 direct egress |
| 3b | `curl -4` proxy domain | 2xx/3xx (a 200 from a CN line proves the proxy carried it) |
| 3c | `curl -6` proxy domain | fails to resolve — `rc=6` is the pass |
| 4 | forced IPv6 literal | Clash API `rule` contains `ip_version=6` |

Control run against `1.1.1.1` (a resolver with no suppression) produces the expected
pre-change shape — §1 green, §2 red, exit 1 — confirming the script measures sing-box
and not the network.

### Three harness traps, and how the script handles them

Found by running the first version against the live box; all three produced
*false* results that looked like config faults.

**1. `dig` silently substitutes the query type.** macOS ships DiG 9.10.6, which
predates HTTPS/SVCB (type 65). Asking for `HTTPS` does not error — it queries **A**
and returns A records, which reads exactly like "the suppression rule did not match":

```
;; QUESTION SECTION:
;www.google.com.			IN	A          <- not HTTPS
```

The script asks for `TYPE65` (portable, RFC 3597) and additionally parses the
QUESTION section to assert dig asked for what it was told. A mismatch is reported
as SKIP — untestable here — not FAIL. Note the parser must anchor on
`;; QUESTION SECTION:`; dig also echoes its own command line as
`; <<>> DiG 9.10.6 <<>> ... HTTPS`, and a naive `/^;/` match reads the type out of
*that* and defeats the check.

**2. `curl -6` does not mean IPv6.** On a host with no global IPv6 source address,
macOS `getaddrinfo(AF_INET6)` applies `AI_V4MAPPED` and returns IPv4 addresses in
IPv6 clothing:

```
curl -6 https://www.baidu.com   ->  peer=::ffff:183.2.172.177
```

So `curl -6` on such a client yields a **false PASS** for the direct domain (it
never touched IPv6) and a **false FAIL** for the proxied one (200 over IPv4, read as
an AAAA leak). The script therefore tests IPv6 with `--resolve DOMAIN:443:[literal]`,
which bypasses `getaddrinfo` entirely, and treats a `::ffff:` peer in §3c as SKIP
with §2 named as authoritative.

**3. §4 can pick the wrong connection.** Selecting `/connections` by hostname and
taking the first match grabs any idle IPv4 connection to that host — a browser tab,
or §3's own `curl -4` — and reports its rule as the floor test's verdict. The
selector requires `destinationIP` to contain `:`.

A preflight (`has_global_ipv6`) reports client IPv6 capability up front and turns
§3a and §4 into SKIPs when there is none, rather than letting them fail for a reason
that has nothing to do with sing-box.

### Manual equivalents

```bash
sing-box check -c /etc/sing-box/config.json && echo CONFIG_OK

dig @192.168.9.253 www.baidu.com  AAAA    # NOERROR, >0 answers
dig @192.168.9.253 www.google.com AAAA    # NOERROR, 0 answers
dig @192.168.9.253 www.google.com TYPE65  # NOERROR, 0 answers  (NOT "HTTPS" — see below)

# which outbound actually carried it (hold a connection open first)
curl -6 -sS -o /dev/null --max-time 60 --limit-rate 2k https://www.baidu.com &
curl -s http://192.168.9.253:9095/connections | jq -r '
  .connections[] | select((.metadata.host // "") | test("baidu|google"))
  | "dest=\(.metadata.destinationIP)  rule=\(.rule)  chain=\(.chains | reverse | join(" -> "))"'
```

`chains` arrives **reversed** — index 0 is the leaf actually dialled, the last element
is the outbound the rule named. `rule` is the literal `<rule.String()> =>
<action.String()>` with no rule index, so `ip_version=6` appearing there is the direct
fingerprint of Layer A firing.

### Exercising the floor

Layers B and A are mutually masking: if B works, A never fires for a proxied name.
Force an IPv6 literal past DNS:

```bash
curl -sS -o /dev/null --max-time 8 \
  --resolve 'www.google.com:443:[2404:6800:4012:1::2004]' https://www.google.com
```

Expect a timeout, and `rule=ip_version=6 => route(➡️ 直连)` in the Clash API. A chain
showing `Google` or a node tag means the `ip_version` rule sits too low.

### Caching notes

- **No server-side flush needed.** `dns/router.go:1168` returns the `predefined`
  response *before* `r.client.Exchange`, and the DNS cache lives inside
  `client.Exchange`. Neither the in-memory cache nor `cache.db` can serve a stale AAAA
  past this rule.
- **Client cache does lie.** `dig` bypasses it; `curl` goes through `getaddrinfo`.
  On macOS: `sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder`.
- **LAN resolvers are all hijacked.** Route rule `{"protocol":"dns","action":"hijack-dns"}`
  captures DNS to *any* server, so `dig @8.8.8.8 AAAA www.google.com` from a LAN client
  returns the suppressed answer too. Use DoH (`cloudflare-dns.com`, `dns.google`) to get a
  real off-path answer — the script does this automatically for §4.

---

## 7. Failure reference

| Symptom | Cause |
|---|---|
| `sing-box check` errors on legacy strategy | a `strategy` key survives in a `dns.rules` action — remove it |
| proxy domain AAAA returns records | rule sits below the `evaluate` rules, or its rule-set is missing from the list |
| proxy domain AAAA returns NXDOMAIN | wrong `rcode`; must be `NOERROR` |
| direct domain AAAA returns 0 answers | a CN-covering set leaked into the suppression list |
| forced-v6 chain shows a node tag | `ip_version` rule is too low in `route.rules` |
| `curl -6 https://<proxy domain>` returns 200 via a `::ffff:` peer | harness artifact — client has no IPv6, macOS returned an IPv4-mapped address |
| `curl -6 https://<proxy domain>` returns 200 via a real IPv6 peer | genuine leak — client is resolving via DoH or another resolver, not sing-box |
| `HTTPS` query returns A records | `dig` < 9.16 substituted type A — ask for `TYPE65` |
| §4 reports an IPv4 `dest` | wrong connection selected — filter `/connections` on an IPv6 `destinationIP` |

---

## 8. Status

Both edits are **applied** to `bin/2.json` and deployed: Layer B at `dns.rules[1]`,
Layer A at `route.rules[5]` (after both `hijack-dns` rules, before `clash_mode`).

Verified against the live box at `192.168.9.253`:

- **Layer B — confirmed working.** `www.google.com` AAAA and TYPE65 both return
  NOERROR with 0 answers; `www.baidu.com` keeps 3 AAAA answers; A records unaffected
  on both.
- **Layer A — not yet exercised.** §3a and §4 require a client with real IPv6. The
  Mac used for testing has no global IPv6 address, so both correctly SKIP. Re-run
  from an IPv6-capable LAN client, or on the sing-box box itself, to close this out.
