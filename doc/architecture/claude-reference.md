# sing-box-easy implementation notes

This preserves the detailed project notes from the root `CLAUDE.md` at `cfe8e79`.
Use the [current instructions](../../CLAUDE.md) and [local setup](../ONBOARDING.md)
for new work. The commands, paths, endpoint list and test coverage below describe
earlier revisions. Check the relevant package before relying on a specific detail.

<!-- Previous local session reference: claude --resume dd747f67-5dd5-4ea0-b4af-9bf313c2a125 -->

## Project Overview

sing-box-easy is a RESTful API service for managing sing-box configurations and controlling the sing-box proxy service. It provides:
- Full sing-box configuration management (Inbound, Outbound, DNS, Route, etc.)
- Service lifecycle control (start, stop, restart)
- Subscription management with auto-update
- Multi-protocol node parsing (shadowsocks, vmess, trojan, vless)
- Vue 3 + TypeScript frontend with Tailwind CSS

## Build and Run Commands

### Backend (Go)
```bash
# Build
go build -o sing-box-easy ./main.go

# Run with default config (app.yml)
./sing-box-easy

# Run with custom config
./sing-box-easy -c /path/to/config.yml

# Run in dev mode (uses bin/app.yml — port 5100, DB in ./bin/, DEBUG=true)
./dev.sh  # equivalent to: DEBUG=true go run . -c bin/app.yml

# Run tests
go test ./...

# Run specific test
go test ./app/pkg/subscription/internal/feed/protocol -v -run TestTrojanParser
```

### Frontend (Vue 3)

**Always use `bun` for the frontend** (install, scripts, and package management) — do NOT use `npm`/`npx`/`yarn`/`pnpm`.

```bash
cd frontend

# Install dependencies
bun install

# Dev server
bun run dev

# Build for production (runs vue-tsc type-check + vite build)
bun run build

# Preview production build
bun run preview

# Run a one-off binary (npx equivalent)
bunx <tool>
```

## Configuration

- **App config**: `app.yml` (copy from `app.yml.example`)
- **sing-box config**: Managed via API, default path `/etc/sing-box/config.json`
- **Database**: SQLite database at `/etc/sing-box/sing-box-easy.db` (stores subscriptions and init state)
- **Subscriptions**: Now stored in SQLite database (legacy JSON path kept for migration)
- Port can be overridden via `HTTP_PORT` environment variable

## Architecture

### Backend Structure

**Core Packages**:
- `app/pkg/appconfig/` - Application configuration loading (app.yml), including `github.oauth_client_id` / `github.proxy`
- `app/pkg/githubauth/` - GitHub sign-in via OAuth Device Flow (RFC 8628): no client secret, no callback URL, so it works at any self-hosted address. `device.go` speaks the protocol; `manager.go` owns login sessions and persists the issued token through the `TokenStore` interface (satisfied by `settings.ManagerXORM`). The device code never leaves the server
- `app/pkg/singbox/` - everything that serves the sing-box process, layered bottom-up (enforced by `app/architecture/layering_test.go`):
  ```
  singbox/core                    the binary: version (ONE parser), `sing-box check`, capability gates
  singbox/clashapi                the running process: client for its Clash-compatible API
  singbox/config                  config.Manager: raw document, sections, staging, validate, atomic rename
  singbox/config/history          DB-backed version history (implements config.VersionStore)
  singbox/config/sections         dns / route / inbound / experimental editors (raw JSON)
  singbox/install                 installs the binary (script / opkg), the Clash dashboard, the first config; setup state
  singbox/config/outbounds        outbound editor + subscription Reconciler
    ├── nodegroup                 selector/urltest building, member pruning, endpoint classification
    ├── nodetag                   fingerprinted node-tag minting and legacy-shape candidates
    └── rules                     Outbound Node Rules (Filters/Groups)
  singbox                         the process controller (package singbox, files at the root)
  ```
  `sections` and `outbounds` are siblings and never import each other: `subscription` imports `outbounds` for the Reconciler and must not drag the section editors in with it. `install` imports only `config` and `core` — host detection (`SystemType`) lives in `platform/sysinfo`, not in the controller. `nodegroup`/`nodetag` are leaves because both `outbounds` and `rules` need them — folding them into `outbounds` would be an import cycle. Every package's name matches its directory
- `app/pkg/singbox/config/` - sing-box config management with validation and rollback. `config.Service` is the whole-document + history surface the config handlers use
- `app/pkg/singbox/config/history/` - DB-backed config version history store (XORM) + retention cleaner (used by `config.Manager` snapshots and the rollback endpoints)
- `app/pkg/settings/` - Application settings persistence (XORM); served via `GET/PUT /settings`
- `app/pkg/singbox/` - sing-box service lifecycle control (start/stop/restart). A `Backend` interface (`backend.go`) abstracts the init system, detected in order: `systemd` (systemctl + journald), `procd` (OpenWrt `/etc/init.d/sing-box` + logread), `process` (direct spawn/signal). The `Controller` owns config validation and delegates lifecycle to the backend
- `app/webui/` - frontend bundle embedded into the binary via `go:embed` (release builds copy the vite dist in before compiling; a committed placeholder covers dev builds). SPA serving prefers an on-disk `./dist`, falling back to the embedded bundle — single-binary installs (OpenWrt ipk) ship no dist directory
- `app/pkg/platform/openwrtnet/` - OpenWrt host-network integration applied around the sing-box lifecycle. `DerivePlan` reads the config (as generic JSON — `Inbound.Options` is a registry-populated `any`) for a tun inbound and for the inbound named by a `hijack-dns` route rule; `Manager.Apply` then creates a `sing-box-easy` firewall zone for the tun device (`masq=0` on purpose: sing-box dials its own outbounds, so NAT would erase the client IP that route rules match on) and repoints dnsmasq at sing-box's DNS port, recording the previous upstreams. It also exempts the names a `hosts` DNS server maps to a private address from dnsmasq's rebind protection (`rebind_domain`) — once dnsmasq forwards to sing-box those answers arrive from an "upstream" and `stop-dns-rebind` strips them, so the client sees NOERROR with zero records for a name sing-box resolved correctly. Every dhcp edit is staged and committed together so dnsmasq restarts once. `Manager.Revert` restores the upstreams and removes only the exemptions it added. State lives in `/etc/sing-box/.openwrt-net-state.json` so it survives a panel restart. Every operation is a no-op off OpenWrt. Wired into `singbox.Controller`: apply **before** `backend.Start` (the tun device appears with sing-box, and until its zone exists fw4 resets everything coming back off it), revert **after** `backend.Stop`
- `app/pkg/diagnostics/ruleset/` - Evaluates `route.rule_set` **without a running sing-box**. Remote sets are read from the same bbolt cache file sing-box populates (`experimental.cache_file`), local ones from their path; both are decoded with sing-box's own `common/srs`. bbolt gives writers an exclusive flock, so a read-only open blocks while sing-box runs — the file is then copied and the copy read. Matching is reimplemented in `matcher.go` rather than delegated to `route/rule`, which would drag the whole sing-box runtime (sing-tun, gvisor, tfo-go, quic-go) into a panel that otherwise depends on `option` + `constant` alone; each rule carries its upstream line reference. Verdicts are **tri-state** — "could not read geoip-cn" and "not in geoip-cn" route differently, and a two-state matcher has to guess
- `app/pkg/diagnostics/route/` - The route simulator behind `POST /route/probe`. Walks `route.rules` the way `route/route.go` does and reports where a destination *would* go, before any traffic exists
- `app/pkg/singbox/clashapi/` - The panel's client for sing-box's Clash-compatible API: controller URL resolution (`external_controller` is a LISTEN address — `:9090`/`0.0.0.0:9090` are rewritten to loopback), bearer, status classification, and typed `Connections()`/`Rules()`. The DNS probe's client wraps it. **Plain HTTP only**: every sing-box streaming endpoint also answers a plain GET (`/connections` = one snapshot, `/traffic` = chunked JSON lines), so there is no WebSocket dependency. Two payload facts the package documents because both differ from what a Clash dashboard would lead you to expect: `chains` is **reversed** (index 0 is the leaf actually dialled, the LAST element is the outbound the rule named), and `rule` is `<rule.String()> => <action.String()>` — or the literal `final` — with **no rule index anywhere**. Verified identical across sing-box 1.12.12, 1.13.12 and the 1.14 beta
- `app/pkg/traffic/` - Turns `/connections` snapshots into the frames behind `GET /traffic/flow/stream` (the Overview diagram's Live overlay). Three derivations the raw payload lacks: **rates** (`Differ` diffs cumulative counters over wall-clock seconds, not per tick, so a late poll is not a burst; a counter that went DOWN — sing-box restarted and reused an id — clamps to 0 rather than drawing a ribbon backwards); **rule index** (`RuleIndex` maps the rule string back to a config position using sing-box's own `/rules`, which returns `router.Rules()` in config order with `payload = rule.String()` and `proxy = action.String()` — the string a connection carries is exactly `payload + " => " + proxy`, so no matcher `String()` is reimplemented; on duplicates the first index wins, since sing-box stops at the first match); and **the exit** (last chain element) with the leaf as `via`. `Aggregate` folds connections onto edges keyed the way the frontend layout is keyed (inbound tag, rule index, exit tag), applies the `source_ip`/`host` filter, and keeps the top three hosts per rule. It also reports `sources` — every client address in the snapshot, with its connection count — collected **before** the filter and ordered by address: it feeds the UI's device picker, and a list built from the filtered connections would collapse to the one address just chosen, leaving no way back to another device. `Run` polls at 1 Hz and re-reads `/rules` when an unmatched string appears, but only after a cooldown: a connection opened before a reload keeps its old rule string for its whole life, and no number of re-reads maps it
- `app/pkg/proxies/` - The **runtime** view of outbound groups behind the Proxies page: which member each group is using right now, each member's last URL-test latency, and switching a selector. Deliberately separate from `singbox/config/outbounds`, which edits what groups ARE; this reports and steers what the running process is DOING with them. A selection goes to sing-box's Clash API (`PUT /proxies/{group}`) and is **never written to `config.json`** — `experimental.cache_file` is what carries it across a restart, and the view reports `selection_persisted` so the page can warn when it is off. Three payload facts: sing-box adds a synthetic `GLOBAL` group "to fix clash dashboard", which is dropped; the `proxies` object is walked token by token (`clashapi.decodeProxies`) because a Go map would shuffle config order; and a group is recognised by the presence of `all`, not by its type string — keying on the name of a type would silently render the next new group type as a plain node. A group's delay is resolved by following `now` to the node actually dialled, not read from the group's own history, which describes whichever member was probed through it last. A failed latency test is a **result** (delay 0), not an error; only "not in the running config" (404) and "cannot reach sing-box" are errors
- `app/pkg/traffic/connections.go` - The per-connection half of the same `/connections` poll: `GET /runtime/connections/stream` emits the raw rows plus rates from the shared `Differ` (no second poller). `chains` is reversed here to run **exit first**, once, so no client has to remember sing-box serialises it leaf first. Closed connections are NOT reported — sing-box exposes them on no endpoint — so the page derives them by diffing frames (`frontend/src/features/connections/connectionsTable.ts`, `trackFrame`), bounded to 500 and held only for the life of the tab
- `app/pkg/subscription/internal/probe/` - Subscription **quality metrics**: availability and average latency per subscription, sampled on a schedule. Answers the question the quota figures cannot — is this feed worth renewing — which only time can answer, so it has to be sampled and kept. The measurement is **delegated to sing-box**: its Clash API `GET /proxies/{tag}/delay` (`clashapi/delay.go`) dials the target through that exact outbound with its real TLS/transport settings, so all six protocols work for free and the number describes a connection someone actually makes. The cost is a stated precondition — probing needs sing-box running with `clash_api`, the same requirement the Overview live view already has. **The `url` MUST be https**: sing-box's delay handler does `if strings.HasPrefix(url, "http://") { url = "" }` and silently substitutes its own default, so an accepted `http://` target would report latency for an endpoint the operator never chose, with nothing on screen disagreeing — `subscription.NormalizeProbeURL` refuses it at the boundary and `EffectiveProbeURL` re-validates at read time (a row written before the rule existed, or by another API client, must not reach the prober). Node results are **tri-state**, not two: a node absent from the RUNNING sing-box is *untestable*, not down, and is excluded from the availability denominator — counting it would blame the provider for an unapplied config. The two empty outcomes stay separate errors (`ErrNoOwnedNodes` vs `ErrNoNodesTestable`) because they look identical from outside and have opposite fixes — "refresh the subscription" against "restart to apply the config"; collapsing them was a real bug, found by running the prober against a live sing-box whose config had been re-tagged. Nothing is recorded when sing-box is unreachable or the secret is wrong: the panel being unable to ask is not evidence of an outage, and a 0% point written there stays in the chart forever. Storage is **one aggregate row per subscription per run** (`repo.ProbeSample`, ~80 B) — per-node history would be ~60x the rows to answer a question only ever asked about right now, so the latest run's per-node detail lives in memory instead. Two retention bounds apply, **trimmed on the write path** rather than by a cron (a misconfigured interval would otherwise fill a router's overlay between nightly sweeps): an age window and a per-subscription point cap, whichever bites first. Measured on the production config: a 37-node subscription sweeps in **5.2 s**, and 103 all-dead nodes take **65 s** at the fixed 8-way concurrency — comfortably inside the 10-minute default. Latency is averaged over the REACHABLE nodes only; folding a timeout in as 5000 ms would make a partly-dead feed read as a slow one, which is a different problem with a different fix. `Runner.Stop` waits for **any** run in flight, not just the scheduled sweep — the per-row "probe now" button runs on its own HTTP goroutine outside the scheduler loop, so waiting only for the loop returned while a manual probe was still writing; it also cancels a shutdown context that both paths derive from, or a Stop arriving just after a sweep began would block for the sweep's 15-minute ceiling. Both are pinned by `lifecycle_test.go`, which fails against the previous implementation. One run at a time is a deliberate shared gate: a long manual probe makes that interval's sweep skip, which is preferable to two sweeps doubling the load on a device that is also routing traffic
- `app/pkg/platform/lanclients/` - LAN devices for the route rule `source_mac_address` / `source_hostname` pickers (`GET /system/lan-clients`). Merges three read-only sources by MAC: dnsmasq's lease file (path from `uci dhcp.@dnsmasq[0].leasefile`, default `/tmp/dhcp.leases`), static `@host` sections from `uci show dhcp`, and `/proc/net/arp` — the neighbour table sing-box itself resolves `source_mac_address` from, which also covers clients with a hand-set IP. An ARP entry that kept its MAC without the complete flag (`0x2`) is reported **offline**, not dropped. Hostname priority is static name > DHCP-announced name; IP and liveness prefer the neighbour table. Each source fails on its own into `warnings`. Enabled only on OpenWrt (`supported: false` elsewhere, and the UI falls back to free-text chips)
- `app/pkg/platform/process/` - Process discovery and signaling helpers (pgrep/SIGTERM/SIGHUP)
- `app/pkg/database/` - SQLite database management, migrations, and JSON import
- `app/pkg/subscription/` - Subscription CRUD + cron AutoUpdater (database-backed)
- `app/pkg/singbox/config/outbounds/rules/` - Outbound Node Rules: Filters (keyword/tag-matched node buckets) + Groups (sets of Filters). Pure matcher + XORM manager; `BuildSpecs`/`nodegroup.BuildGroupOutbounds` materialize selector/urltest groups on each subscription update. The matcher runs over a `NodePool` with two halves: `Endpoints` (real exit nodes — one matching nothing falls through to the fallback Filter) and `OptIn` (`nodegroup.OptInTags`, today the `direct` outbounds). An opt-in tag joins a Filter only when a matcher names it and NEVER reaches the fallback — a urltest that quietly acquired `direct` elects it on every probe (zero latency wins) and silently routes everything unproxied. `POST /node-rules/preview` returns them as `optional` so the UI's node pickers can offer them. **A `code` matcher sees only the display name** (`displayName` in `tagparts.go`), never the whole tag: a tag ends in the node's endpoint, so matching all of it let the SERVER's hostname vote — every node on `s4.usghq.ps1ksydn.com` matched US through `usghq`, so Hong Kong and Taiwan joined a US-only filter and its urltest then sent that traffic out through Hong Kong. ASCII synonyms additionally require word boundaries, because a two-letter code is a substring of ordinary words (`us` in Belarus/Cyprus, `in` in Singapore/link, `de` in Sweden); CJK synonyms and emoji flags have no boundaries and stay plain substrings. `keyword`/`emoji` matchers still see the FULL tag — operators paste whole tags as excludes to pin one node, and widening those would silently re-admit the node they were written to remove
- `app/pkg/singbox/install/state/` - Initialization state management (database-backed)
- `app/pkg/subscription/internal/feed/` - Node parsing and subscription fetching. The canonical feed is a base64 list of proxy URIs, but two other shapes are common enough that rejecting them loses a working subscription, so `foreign.go` handles them **after** base64 decoding fails (a well-formed feed never reaches it): a Clash/Mihomo YAML profile, and a plain-text URI list. Fetching also carries a **User-Agent fallback**: the request goes out under a neutral `sbe-fetcher/1.0` because many panels content-negotiate a client-native config on a known client name — but some gate the other way and answer 404 to everything not on a client whitelist, so a 4xx (and only a 4xx — a 5xx is the panel failing at a request it accepted) is retried once as `v2rayN/6.23`
- `app/pkg/subscription/internal/feed/clash/` - Imports the `proxies:` list of a Clash/Mihomo profile as nodes. Everything else in the profile (rules, proxy-groups, DNS) is ignored on purpose — sing-box-easy owns routing itself. Proxies are kept as raw maps rather than typed structs: the key set differs per proxy type and providers add vendor keys freely, so the accessors in `value.go` do the narrowing. A type sing-box has no outbound for is returned in a `Skipped` list and logged, not swallowed — a subscription that silently imports 40 of 50 nodes reads as a panel bug. TLS is forced on for the TLS-framed protocols (trojan/hysteria2/anytls), where Clash omits `tls: true` because there is nothing to toggle and a missing block would dial plaintext. Two decode details matter: a list entry that is not a mapping makes yaml.v3 return a `*yaml.TypeError` **after** decoding every sibling it could, so that error is tolerated (the bad rows become `Skipped`) while a real syntax error stays fatal; and tags are made unique here, because an outbound tag is a primary key to sing-box — a repeated provider name fails `sing-box check` and rolls back the whole config update, naming the tag but neither of the feed entries that collided
- `app/pkg/singbox/install/` - sing-box and dashboard installation (task-based). `buildInstallCommand` is platform-aware: official install script (curl) on Debian/other Linux, `opkg install sing-box` on OpenWrt (pinned versions download the static release tarball with BusyBox wget). Dashboard installs (`dashboard.go`) must finish the job in two places the earlier version left undone: `extractDashboardZip` **strips the archive's single wrapper directory** the way sing-box's own downloader does (`zipIsInSingleDirectory`), because GitHub's `archive/<branch>.zip` nests everything under `<repo>-<branch>/` and sing-box serves `external_ui` as a plain static root — extracting verbatim put the app at `<external_ui>/zashboard-gh-pages/index.html`, a 404 dashboard that `GetDashboardStatus` also reported as "not installed"; and `persistExternalUI` **writes the install directory back to `experimental.clash_api.external_ui`**, since nothing else does — the files landed on disk and the config never mentioned them, so the download button was a no-op from sing-box's point of view
- `app/pkg/appupdate/` - sing-box-easy self-update: GitHub release listing (cached), tarball download + sha256 verification, atomic binary/`dist` swap with rollback, then `execve` restart. Binary-only packages (embedded frontend) skip the dist swap. On OpenWrt ipk installs (detected via `/usr/lib/opkg/status`) tarball self-update is refused — updates go through opkg instead, either installed by the panel through a detached helper or by the operator (see `/version/install-package`). Running version comes from the `-X ...appupdate.Version` ldflag stamped by `.github/workflows/release.yml`, falling back to a `.sing-box-easy-version` file written on each update. GitHub calls are authenticated with the token issued by `githubauth` sign-in (or the `GITHUB_TOKEN` env var) — 60 req/h anonymous vs 5000 req/h authenticated — and use ETag/`If-None-Match` conditional requests, which return 304 and cost no rate-limit quota
- `app/pkg/logger/` - Zap logger setup + Hertz logger adapter

**Protocol Parsers** (`app/pkg/subscription/internal/feed/protocol/`):
- Factory pattern for creating protocol-specific parsers
- Currently supports: Shadowsocks (ss://), VMess (vmess://), Trojan (trojan://), VLESS (vless://), Hysteria2 (hysteria2://), AnyTLS (anytls://)
- Each parser implements `node.SubNodeParser` interface
- `password@host:port` style links (hysteria2, anytls) share `parseUserinfoURI` in `helpers.go`. The order it enforces is the point: the path is stripped from the **authority**, after the `@` split, never from the whole link — these passwords are often raw base64, and a `/` inside one used to truncate away the `@host:port` that followed, so the node silently vanished from an otherwise valid subscription
- New protocols: Add parser file + register in `ppMap` in `protocol.go`

**HTTP Layer**:
- Framework: CloudWeGo Hertz (high-performance HTTP framework)
- Routes: `app/routes/apiv1/` - All API handlers
- API prefix: `/api/v1/` (with `/api/1.12.12/` retained as a permanent alias)
- Route registration: `routes.go`; every route is declared ONCE and mirrored
  onto each prefix in `apiPrefixes` (`api_prefix.go`)

### Configuration Safety Mechanism

All config modifications follow a safe workflow (implemented in `config.Manager`):
1. Write to a staging file `.config_new.tmp` (same directory as `config.json`, so
   the final `os.Rename` is atomic on one filesystem). The name intentionally
   does NOT end in `.json` so a sing-box running in directory mode
   (`sing-box -C <dir>`) never merges it and aborts on duplicate tags.
2. Validate using `sing-box check` command
3. On success:
   - Snapshot the current `config.json` into the DB-backed version history
     (see "Config version history" — there is no more `config.old.json` file)
   - Atomically rename the staging file over `config.json`
4. On failure: Keep original config, remove the staging file
   **Step 2 is not `sing-box check` alone.** The panel runs its own pre-check
   first (`reference_check.go`), because `check` builds the outbounds and parses
   the route but never STARTS the router — and it is at start that sing-box
   resolves the tags the route names. A `route.final`, a route rule
   (`outbound`, including sub-rules of logical rules), a rule-set
   `download_detour` or a DNS server `detour` naming an outbound that does not
   exist passes `check` and then kills the service ("default outbound not
   found"); under a respawning init system that is a crash loop on the router.
   The pre-check resolves those references itself, against `outbounds` **and**
   `endpoints` (a wireguard/tailscale endpoint is a legal route target since
   1.11), and also reports a referenced selector/urltest with no members. It
   runs at three doors, with a deliberately different rule at each:
   - **every save** (`saveDocumentLocked`) refuses only problems the save would
     ADD. One already present does not block it, or a config with two broken
     references could never be repaired one edit at a time. Problems are keyed
     by kind + field + tag, not by index, so reordering a broken rule is not a
     new problem.
   - **validate-only** (`POST /config/validate`) reports every problem: it is a
     question about that document as a whole.
   - **before start/restart/reload** (`ValidateCurrentConfig`) nothing is
     grandfathered: the core is about to fail on it anyway, and naming the
     setting beats a respawn loop.

   Everything is read from raw JSON and any section with an unexpected shape is
   skipped — a guard that cannot read a section must not invent a problem in it.
   The API answers with `CodeConfigError` and
   `data: {reason: "outbound_reference", problems: [{kind, field, where, tag}]}`
   (`respondConfigError`); `reason` is what the client keys on, so another kind
   of config error can use the code later. The frontend's API client hands that
   body to `useConfigProblem`, which opens the app-wide `ConfigProblemDialog`:
   each problem listed, grouped by the page that fixes it, with a button there
   (`app/recovery/configProblems.ts` holds the field→page map). An empty node-rules
   filter is dropped from the config, never emitted (sing-box rejects a group
   with no members), which is how a `route.final` pointing at the fallback
   group came to dangle in the first place.
5. Rollback available via `/api/v1/config/rollback` (or to a specific
   version via `/api/v1/config/versions/:id/rollback`)

### Service Control Architecture

The `singbox.Controller` manages sing-box lifecycle:
- Uses `pgrep` to check process status
- Validates config before any start/restart operation
- Graceful shutdown via SIGTERM, force stop via SIGKILL
- Reload support via SIGHUP (falls back to restart if unsupported)

### Database Architecture

The application uses SQLite with XORM ORM for persistent storage:
- **ORM**: XORM (xorm.io/xorm) for struct-based models
- **Database initialization**: Automatic on startup via `database.Init()`
- **Schema migrations**: Automatic sync via `engine.Sync2()` (no manual SQL)
- **Models**: `database.InitState`, `database.Subscription` structs
- **Automatic migration**: JSON files automatically imported on first run
- **Tables**: `init_state`, `subscriptions`
- **Managers**: XORM-backed managers with interface compatibility

### Subscription Flow

1. User adds subscription with URL and settings
2. Subscription stored in SQLite database
3. `SubLink.fetchNodes()` downloads and base64-decodes content
4. Each line parsed through protocol factory
5. Parsed nodes can be added to outbounds as batch
6. Auto-update can be configured per subscription
7. All subscription data persisted in database with ACID guarantees

### Subscription outbound tags

A node imported from a subscription is tagged `<name> <fingerprint> | <subID>`:
the provider's display name, 8 hex characters of md5 over `server:port`, and the
owning subscription's ID. Only the middle part is machine-made — it exists to
keep tags unique when a provider ships two nodes with the same name, which
sing-box requires (a duplicate tag fails `sing-box check`).

The endpoint used to be spelled out (`… s4.usghq.ps1ksydn.com:37219 | sub_x`).
Hashing it shortens tags by ~40% on a real feed (53 → 31 characters average) and
removes a hostname that a `code` matcher was reading as evidence of the node's
country. The cost is stated rather than hidden: you can no longer read a node's
endpoint out of `config.json`, so identifying one means hashing the candidate
endpoint (`nodetag.FingerprintEndpointKey`) and grepping for it. md5 is an
identity function here, not a security primitive.

Two compatibility paths keep the format change from being destructive:

- `fingerprintLegacyTag` (auto_updater.go) converts an old tag and re-matches
  it, so a refresh migrates the format as **renames**, not delete-plus-add. The
  difference is not cosmetic: a delete drops the node from every selector and
  urltest that references it (`renameMap` in `applyChanges` carries a rename
  across, a deletion does not). Measured on a real config: 34 updated, 0 added,
  0 deleted, and every group kept its members.
- `legacyTagValue` (singbox/config/outbounds/rules/tagparts.go) converts a saved matcher/exclude
  value that IS a full old-format tag. An exclude that matches nothing fails
  silently — it re-admits exactly the node an operator removed on purpose.

Every path that mints a node tag uses this shape — the subscription updater, the
batch add behind `POST /outbounds/batch`, and the single add behind
`POST /outbounds` — via `nodetag.OutboundTagCandidates`, whose first element is
the tag to write and whose rest are the shapes an older build produced. The
"already exists" check on both add paths tests every candidate, so re-pasting
links that were added before the change is still a skip rather than a second
copy under a new tag. A bare display name is deliberately not a candidate: two
providers legitimately ship a "香港 01".

Route rules that name a node tag directly are NOT rewritten; they normally name
a group, which is stable.

### Subscription official link

A subscription carries `official_url` — the provider's own site, where an
operator tops up or renews. It is auto-filled on refresh from whichever source
the feed offers (`app/pkg/subscription/official_url.go`): the
`profile-web-page-url` response header first, then an info entry whose label
says so ("官网：https://…"). `siteLabelKeywords` is deliberately narrower than
`DefaultInfoLabelKeywords` — a 客服 (support) entry is metadata and often holds
a URL, but it is not where "top up" should go.

Two rules matter:

- **Fill only while empty** (`officialURLToPersist`). Providers move domains and
  mirrors keep reporting the old one, so an operator who corrects the link by
  hand must be able to trust that the next refresh leaves it alone.
- **http(s) only, enforced twice.** The value is third-party text that ends up
  in an `href`, so `javascript:`/`data:` must never reach the DOM.
  `NormalizeOfficialURL` guards the write (handler + refresh) and
  `frontend/src/shared/safeExternalUrl.ts` guards the render — not redundancy: a
  row written before the rule existed, or by any other API client, still reaches
  the render path. Both promote a bare domain to https, and the frontend adds
  `rel="noopener noreferrer"` since the target page is provider-chosen.

The name in `SubscriptionsPage.vue` and `SubscriptionsOverviewCard.vue` becomes that
link when one is known, and stays plain text otherwise.

### Subscription probe settings

A subscription carries `probe_enabled` (default **true**, including for rows that
predate the feature — an opt-in metric leaves the quality chart empty on every
existing install, which reads as the feature being broken rather than as it
being off) and `probe_url`.

The URL is **per subscription** because a provider whose nodes cannot reach
Google reads as 0% available against `gstatic` while working perfectly; the
operator has to be able to point the test somewhere the feed can actually get
to. Empty means the default. It must be https — see `app/pkg/subscription/internal/probe/` for why
that is a correctness rule and not a preference.

Note for anyone adding a field here: `ManagerXORM.Update` writes an **explicit
column list**, so a new column must be added to `cols` or it is silently never
persisted. And because Go decodes an absent JSON bool as `false`, the add/update
handlers read `probe_enabled` out of the raw body (`probeEnabledFromBody`) to
tell "not sent" from "set to false" — without that, any client that predates the
field would turn probing off on every save.

### Subscription info nodes

Account metadata (traffic left, expiry, reset countdown) arrives through three
provider-dependent channels, handled in `app/pkg/subscription/info_node.go`:

1. the standard `Subscription-Userinfo` response header (`parseUserinfo`);
2. "info nodes" pointed at a loopback address (`isLoopbackNode`);
3. "info nodes" that are ordinary, fully-routable entries — usually clones of the
   first real node — distinguished only by their display name (`isInfoLabel`),
   e.g. 良心云's `剩余流量：4.7 TB`.

Case 3 requires **both** a `<label><colon><value>` shape (fullwidth `：` or ASCII
`:`) and a keyword inside the label, so region names like `🇭🇰香港：01` are never
swallowed. The keyword list is operator-editable (Subscriptions page → "Info
Keywords" → `PUT /settings/subscription-info-keywords`, stored as a JSON array in
`settings` under `subscription_info_keywords`); an empty override falls back to
`subscription.DefaultInfoLabelKeywords`. The updater reads it per refresh via the
`InfoKeywordsProvider` interface, so edits apply without a restart. Info nodes are
kept out of `config.json`: they are not usable exits and their names change every
refresh, which would otherwise churn the outbound list.

### Frontend Architecture

- **Framework**: Vue 3 + TypeScript + Vite
- The [module map](frontend-modules-plan.md) records capability owners and integration points. Run `bun run check:architecture` after changing dependencies.
- **Routing**: `src/app/router/index.ts` owns Vue Router, the deployment and session guards, and the dashboard’s lazy entries. Overview, Settings and multi-feature route adapters live under `src/app/`.
- **State**: Keep shared domain state in the owning feature’s Pinia store and editor drafts in the active pane. The app supplies the read catalog for schema controls.
- **i18n and controls**: Locales live in `src/i18n/`, generic controls in `src/shared/ui/`, Volt components in `src/shared/ui/volt/` and application plugins in `src/app/plugins/`.
- **Styling**: Tailwind CSS v4 + DaisyUI utility classes; PrimeVue + HeadlessUI for components; Heroicons for icons
- **API Client**: Axios transport in `src/shared/runtime/http.ts` (`baseURL: /api/v1`, from `src/shared/runtime/apiBase.ts`), with one service module per domain (`config.ts`, `dns.ts`, `outbound.ts`, …)
- **Editor**: Monaco (via `monaco-editor-vue3`) — kept in its own chunk by `vite.config.ts`
- **Dev proxy**: `vite.config.ts` proxies `/api/*` to `http://localhost:5100` — match this with `server.port` in `bin/app.yml` when changing dev ports
- **Navigation shell**: two layouts share one `menuItems` tree — `Sidebar.vue` everywhere, `Topbar.vue` on OpenWrt (LuCI already owns the left edge of the screen there). `Dashboard.vue` picks between them via `useDeployment`'s `isOpenWrt`, which is resolved by the router guard before the view mounts so the correct layout renders on first paint. Shared chrome (version + update badge, live service dot, signed-in user, logout) lives in `useNavChrome`
- **Cross-page focus links** (`shared/focusTarget.ts` + `shared/ui/useFocusTarget.ts` + `style/focus.css`): a page that names something edited elsewhere links to it as `?focus=<name>`, and the destination scrolls to that card and tints it. A query value because the names are free text (spaces, emoji, `|`, `/`). Sources: the "managed by node rules" warning in the outbound dialog and the chip on a generated Proxies card (both → Node Rules; a managed outbound's tag IS its Filter's or Group's name), and a connection's details (first chain hop → Proxies, rule-set names → Rule Sets). A link is only rendered when its target exists — the first hop only when it is a group, a rule-set name only when the config defines it — so a format this does not anticipate degrades to plain text, never to a link that highlights nothing. Rule-set tags are picked out of sing-box's own rule string (`rule_set=[a b c]` / `rule_set=a`) by `splitRuleByRuleSets`, which never drops a character. Three things that were wrong first: the highlight rule must outrank the unlayered glass shim (`.liquid-app article.bg-white`), hence the repeated class; the tint is laid over the card's background as an image, because swapping an opaque dark card for a translucent colour left it looking like its neighbours; and the scroll is retried until the card exists, because a store that another page already filled makes "data ready" true before anything has rendered
- **Screens**: A single-capability screen lives under `src/features/<capability>/`. The dashboard shell is `src/app/shell/Dashboard.vue`. Experiments and fixtures live under `src/lab/` and `src/demo/`.
- **Subscription quality** (`SubscriptionQualityCell` + `SubscriptionQualityDialog` + `ProbeTrendChart`, geometry in `shared/ui/probe/probeChart.ts`): availability and latency over time, per subscription. **Two stacked panels sharing one x-axis, not one chart with two y-axes** — the quantities are unrelated and in unrelated units, and a dual-axis chart makes the reader work out which line belongs to which scale before either number means anything. No chart library: it is two line panels, and a dependency to draw them would outweigh the screen. Availability is drawn on an **absolute 0–100% axis**, never scaled to the data, so a feed that never dropped below 90% is not drawn hugging the floor. A run where nothing answered is **excluded from the latency line** (its `avg_ms` is 0, and plotting that renders a total outage as the fastest moment on the chart) but **included in availability**, which is the whole point of it. The line **breaks where sampling stopped** — the panel records nothing while sing-box is down, and a line drawn straight across that hole asserts an availability never measured, precisely over the window where something was wrong; the break is derived from the median spacing so it works at any server-chosen bucket. The dialog's headline is the **latest single run**, taken from the in-memory node snapshot rather than the last chart point: on a bucketed range that point sums several runs, and it read "331/333 nodes" for a subscription with 37. The node table sorts **worst-first**, since the reason to open it is to find what broke. The availability figure is accompanied by `SegmentedProgress` (`shared/ui/SegmentedProgress.vue`, Ant Design's `<Progress steps>`): discrete blocks, because the quantity IS counted — a continuous bar for "36 of 37 nodes" draws something never measured continuously. It is used in **composition** mode (`percent=100`, a per-block colour array), so the blocks show how the node population splits rather than filling to a percentage. `features/subscriptions/internal/qualitySteps.ts` builds that array and its rounding rule is the point: the green count **floors**, and both minorities are clamped into view — any failure keeps at least one block red, any success at least one green. Arithmetic rounding would paint 36/37 (97.3%) as five green blocks, drawing a feed with a dead node as flawless, and a health gauge that can round a failure away is worse than none because it is trusted. The cost is that one dead node in 37 paints a fifth of the bar; that is accepted because the exact figure is always rendered beside it, so the blocks are the glance and the text is the truth. The Settings card states the disk cost as a **measured** row count and size, not an estimate — the operators most affected are on routers whose root overlay is a few tens of MB
- **Overview traffic-flow card** (`RouteTopologyCard` + `RouteFlowDiagram`, model in `features/topology/routeTopology.ts`, geometry in `features/topology/flowLayout.ts`): draws `inbounds → route.rules → outbounds` from one `GET /config` read. The Route page lists rules as rows, which is right for editing one and wrong for seeing what the config does — two facts are invisible in a list. First, **several rules routinely share one outbound**: the production config reaches `🤖 AI` from three unrelated rules, so exits are keyed by tag and the ribbons converge on a single node, fanned across its edge. The convergence IS the OR; a node drawn per rule would claim three outbounds where sing-box has one. Second, the middle column is an **ordered ladder** that stops at the first match, so it is drawn as one.

  Termination is copied from `app/pkg/diagnostics/route/rule_meta.go`, not reasoned about: only `route`, `reject` and `hijack-dns` stop the walk, and older cores treat the legacy `direct` action as non-terminal. Cores from 1.14.4 reject that action during decode. Direct outbounds are still valid route targets. Mirroring that upstream quirk is deliberate; a picture that silently corrects the engine is a picture of a config that is not running. The three fall-through cases (`route.final` / first outbound / synthesised direct) stay separate for the same reason they do in `diagnostics/route` — reporting "final" for all three sends someone hunting for a key that is not in their config.

  It flags rules naming a missing outbound and rules stranded below a condition-less terminal rule. Since 1.14.5 the core also checks route targets and DNS server references during configuration validation. The panel keeps path-specific diagnostics for all supported versions. An inverted condition-less rule is excluded from that check — it matches nothing, not everything.

  **Live toggle.** The same drawing lit by real connections (`useTrafficFlow` → `/traffic/flow/stream`, re-keyed by `shared/flowOverlay.ts`). The picture never changes shape between the two modes — the overlay only widens, lights and animates what is already there — so expected and actual are compared on ONE diagram. **"Busy only" is the one deliberate exception**, and it is opt-in and live-only for exactly that reason: it folds the rules carrying nothing into collapsed bands (`layoutRouteFlow`'s `hiddenRuleIndices`), because a floor quiets a 28-rung ladder without SHORTENING it and 22 dim rungs still have to be scrolled past. A band sits **where its rules sat** and merges only CONTIGUOUS runs — the ladder stops at the first match, so a band that moved, or one pooling #3 with #19, would misstate the evaluation order the diagram exists to show — and clicking one puts its rules back, since a fold that cannot be undone hides the rule someone came for. What counts as carrying traffic is `RATE_FLOOR` (1 KB/s, down+up), not "appears in the frame": one DNS lookup or keepalive per rule is enough to light the whole ladder, at which point lighting distinguishes nothing. Suppressed rows keep their rates, connection counts and hosts, and the live strip says how many there are — a diagram that went quiet has to explain itself or it reads as a broken stream. Ranking for the pulse happens among the lit flows only, so an idle router animates nothing rather than ranking eight nothings. Only the **top 8** rule ribbons by download rate animate (`TOP_N`); everything else above the floor is lit but still, and idle elements step back to 35% rather than vanish. Dash velocity is a **log** function of bytes/s (`dashDurationFor`): 10 KB/s and 10 MB/s must both read as motion, and on a linear scale everything below the fastest edge looks stopped. **Colour is heat** (`heatFor` → `features/topology/flowHeat.ts`): a function of ABSOLUTE download rate, one tier per decade above the floor (blue, blue, amber, orange), so an extreme is a different colour from its neighbours rather than a slightly darker one, and 1 MB/s looks the same on a quiet router and a busy one — relative-to-frame colouring would paint an idle router's 50 KB/s as blazing. The busiest **three** rows (`RANK_N`) carry a numbered mark on the wire where their ribbon leaves — placed from the ROW, since a pass-through rule has no ribbon and a rank assigned but never drawn reads as "1, 2, 4" — and the mark deliberately never animates: two close flows swap places every second. The **comet** (faint tail, bright head) travels linearly because a rate is constant along its path. An arrival ring that lit the outbound as each comet landed was tried and removed — on a busy exit it is a blink every few hundred milliseconds — so the outbound's heat-coloured outline is the only "receiving" signal. Lighting a ribbon takes 200 ms and quieting it 300 ms (`.fade-live.is-lit`), both on the shell's `cubic-bezier(.32,.72,0,1)`. Live is **on by default while sing-box is running** — the card's question is "is my config doing what I meant", and the overlay is the half that answers it, so a click-first default made the landing view the one with less in it; a stop turns it off and a start turns it back on, which is what makes the view survive the restart the panel triggers on every save. The source filter is a **picker over the frame's `sources`**, not a text box: the panel already knows every client address holding connections, and a typed address with a typo looks exactly like a device with no traffic. The strip carries **no tint**: a full-width tinted bar above content reads as a HEADER, when the row is the opposite of a label — values changing every second plus the controls that shape them — and liveness is already stated by the toggle's own state and by the diagram lighting up. Its two halves are told apart by WEIGHT instead: readouts get the app's uppercase micro-label idiom and a `text-sm` number, with **down** taking the accent because ribbon width, pulse speed and top-N ranking are all functions of it; counts and caveats stay secondary; and the filters keep their own borders, which only read as borders against the card rather than flattening into a tint. The symbol legend under the diagram is **collapsible and persisted** (`sbe-routeflow-legend`) — it is reference material a new install needs two or three times and then never again, so it shelves permanently on one click rather than re-opening every visit. The COLUMN strip stays out of that collapse: it carries the claim that the ladder is ordered and stops at the first match, which is the diagram's thesis rather than a symbol key, and it is the only place that claim survives now that `routeFlow.desc` is gone. The toggle is **disabled unless the service store reports `running`** — the data is served by sing-box itself, so a clickable button that always fails reads as a panel bug; a stop while Live is on turns it off. While on, a dropped stream reconnects after 3 s, because the commonest drop is the restart the panel itself triggers on every config save — precisely when the operator wants to watch. Rates are formatted through `formatRate` (rounded first): they are derived values with floating-point noise, and `formatBytes` — written for integer counts — passes `391.55309828159835 B` straight through below 1 KB. **Full-window mode** moves the card's body into a viewport-filling overlay with one `<Teleport :disabled>` — it MOVES the same subtree rather than rendering a second copy, so the live stream, filter text and hover state survive the switch; a dialog would mount fresh content and reconnect for nothing. In-window rather than the Fullscreen API on purpose (the operator is comparing against a terminal or the Clash dashboard). The diagram takes a `fit` prop there: fill the HEIGHT and keep the ratio, so the whole ladder is on screen at once — the point of the mode — letterboxing on a wide monitor rather than scrolling. **Zoom** (`shared/ui/useDiagramZoom.ts`) exists because both default sizings SHRINK a fixed 1290px canvas — `max-w-full` docked, `fit` full-window — until an 11px rule label renders at six: readable as a shape, unreadable as a sentence, and the card still looks like it fits. It renders the same `viewBox` at a larger pixel size and lets the existing wrapper scroll, rather than transforming the viewBox: panning is then the browser's (two-finger, shift+wheel, scrollbars, arrow keys), already correct at the edges where a hand-rolled transform clips `<title>` hit areas, and SVG scales without resampling so labels get genuinely sharper. `scale === null` means "leave the default alone", so nothing changes for an operator who never touches the control; steps come from a fixed ladder so 100% is always reachable and repeated clicks are reversible, and the step from `null` is taken from the MEASURED factor (`viewBox` width vs rendered width) — stepping from a guess of 1 would jump a shrunk diagram straight to 125%. **Ctrl/⌘+wheel** (which is also how a trackpad pinch arrives) needs `addEventListener(..., { passive: false })`, not an `@wheel` binding: without the `preventDefault` a passive listener cannot cancel, and the browser zooms the page instead. **Ctrl/⌘+drag** pans by moving the same `scrollLeft`/`scrollTop`, so the drag, the scrollbars, the wheel and the keyboard address one position and cannot disagree. It is grab-the-canvas (pointer right → picture right → scroll LEFT), and offsets are recomputed from the drag ORIGIN rather than accumulated per delta: accumulating drifts against the DOM's own clamping, so dragging past an edge and back leaves a dead zone before the picture moves again. `pointercancel` ends a pan as well as `pointerup` (a system gesture delivers a cancel and no up, which would leave the diagram stuck to a buttonless cursor), the modifier is deliberately NOT re-checked mid-drag (it arms the gesture; re-checking abandons the pan when a finger slips), and `contextmenu` is suppressed while a modifier is held because on macOS ctrl+click IS a right-click. The control itself **floats on the diagram**, not in the card header: it is adjacent to what it scales, and being positioned against the wrapper rather than inside the scrolling child it stays reachable at any pan position

## Key Development Patterns

### Schema-driven forms (generated field inventories)

The inbound, DNS server and outbound dialogs are schema-driven, not hand-written
per type. Four layers:

1. **`cmd/gen-option-schema`** reflects over the `option.*` structs that
   `app/pkg/singbox/config/registry.go` constructs and emits one inventory per domain —
   `frontend/src/schemas/{inbound,dnsServer,outbound}Inventory.generated.ts`.
   Deprecation is recovered by parsing sing-box's `// Deprecated:` doc comments
   with `go/ast`, since `reflect` cannot see comments. Regenerate with
   `go generate ./app/pkg/singbox/config/`. Adding the next domain (outbounds,
   endpoints, services) is a row in `domains()` plus a curation file.
2. **`frontend/src/schemas/optionSchema.ts`** holds everything domain-agnostic:
   the tier model, visibility, pruning, defaults. Domains bind it with
   `createSchema`.
3. **`inboundFields.ts` / `dnsServerFields.ts` / `outboundFields.ts`** are pure curation — which
   fields to promote, what control to render, what to call them. Typed against
   the generated keys, so naming a field sing-box does not have is a `vue-tsc`
   error rather than an input that never binds.
4. **`SchemaFieldsEditor.vue`** renders it for all three domains, reusing
   `useOptionalFields` (the composable behind the route- and DNS-rule condition
   forms).

Things that are easy to get wrong:

- Tiers are **core / typical / advanced**, not required/optional. sing-box marks
  almost nothing Required — for `mixed` only `listen` — so tiering follows what
  each doc page's *example* shows. Genuine required-ness lives in
  `features/inbounds/internal/inboundRequiredFields.ts` and `routes/apiv1/dns_validation.go`, and
  runs on save.
- Anything **uncurated resolves to `advanced`** rather than being dropped, so a
  field added by a future sing-box is reachable immediately. Field labels fall
  back to a humanized JSON key, so the locale files only need entries where a
  human label beats the field's own name.
- **The inventory describes the PINNED library, not the installed binary.** The
  repo pins sing-box 1.12.12; a host may run 1.13.x. Drift in the *additive*
  direction is harmless (a knob the form does not offer), but a field or type a
  newer sing-box REMOVED is rejected outright — `sniff` fails config decode on
  1.13, and it used to sit in the form's own "deprecated" row. The generator
  records `since`/`removed` from sing-box's `experimental/deprecated` constants
  and the UI gates against `/core` (`useSingBoxVersion` + `isRetired`).
  Mapping a deprecation entry onto fields is hand-maintained in
  `cmd/gen-option-schema/versions.go`, built from the `deprecated.Report(...)`
  call sites — recheck those on a dependency bump.
- **A full per-version inventory is deliberately NOT built.** Go cannot import
  two versions of one module, so it would need the generator run once per
  version in a throwaway module. Measured 1.12->1.13 drift is ~10 added fields
  and one removed, so the gate above covers the dangerous direction at a
  fraction of the cost. Revisit if the supported version range widens.
- **HTTP/3 DNS is `h3`, never `http3`.** sing-box's constant is
  `C.DNSTypeHTTP3 = "h3"` and its transport registers under that name. The
  registry spelled it `http3`, which broke both directions: a valid config could
  not be parsed, and a config the panel saved could not start.
  `TestDNSTypeHTTP3IsH3` pins it.
- **DNS server handlers must not use `c.Bind`.** `option.DNSServerOptions`
  defines only `UnmarshalJSONContext`; every real field lives behind an
  `Options any` that a reflective bind leaves nil, so the config then fails to
  marshal. Use `bindDNSServer` (`dns_validation.go`). The DNS *rule* handlers
  already carry the same fix.

- **Outbound groups.** `selector`/`urltest` carry an `outbounds` list of other
  tags, edited by the `outbound-list` control (self excluded — a group listing
  itself hangs at start). A selector's `default` uses `outbound-member`, a
  picker over that group's *current* members: sing-box fails at START with
  "default outbound not found" otherwise, which `sing-box check` does not catch.
- **Some outbounds are not owned by the form.** `outbounds/rules` ->
  `BuildGroupOutbounds` rebuilds any outbound whose tag matches a Filter or
  Group name, discarding form edits on the next apply. `GET /outbounds` returns
  `managed_tags` (from `nodegroup.ManagedOutboundTags`) and the dialog warns.

Adding a type means: add it to `config.InboundTypes` / `DNSTypes` /
`OutboundTypes`, add a case to the matching `Create*Options`, regenerate, then
optionally curate. The `Test*TypesAreRegistered` tests fail if a list and the
registry disagree. A type whose option struct legitimately has no fields
(`block`/`dns` outbounds are `option.StubOptions`) must be listed in the
domain's `FieldlessTypes`, so a silently-empty struct still fails loudly.

Schema logic is tested with `bun test` (`frontend/src/schemas/*.test.ts`).

### Adding a New Protocol Parser

1. Create `app/pkg/subscription/internal/feed/protocol/newprotocol.go`
2. Implement struct with `Parse() (*node.SubNode, error)` method
3. Register in `ppMap`: `"newprotocol://": func() node.SubNodeParser { return new(NewProtocol) }`
4. Add test file following `trojan_test.go` pattern

### Adding a New API Endpoint

1. Add handler method in the appropriate `app/routes/apiv1/<domain>_handler.go`
2. Register the route in `app/routes/apiv1/routes.go`
3. Parse the request with `c.Bind(&body)`; on parse error call `respErr(ctx, c, CodeBadRequest, msg)`
4. Use the response helpers from `handler.go` — `respOK(ctx, c, data)` for success and `respErr(ctx, c, code, msg)` for errors. **All responses leave with HTTP 200**; failure semantics live in the business `Code` enum inside the `BasicResponse[T] { code, data, msg }` envelope (see `Code` constants in `handler.go`).
5. Do **not** call raw `c.JSON()` for new endpoints — it bypasses the envelope and the sing-box-aware JSON marshaller.
6. Update the client in the owning feature. Use the HTTP transport in `frontend/src/shared/runtime/http.ts`.
7. Add feature models alongside their clients and shared configuration types under `frontend/src/shared/config/`.

### Config Modification Pattern

Every write goes through `config.Manager` (`app/pkg/singbox/config`), which
stages the file, runs `sing-box check`, snapshots the old version into history
and renames atomically. Pick the entry point by how much of the document the
edit needs to understand:

- **One section, as raw JSON** — `UpdateConfigSection(ctx, "dns", fn)`, where
  `fn` receives and returns that section's `json.RawMessage`. This is the
  default: it never decodes through the pinned `option` structs, so fields a
  newer sing-box added survive the edit. The section editors in
  `singbox/config/sections` use nothing else.
- **Outbounds, typed** — `UpdateOutboundsConfig(ctx, func(*config.SingBoxConfig) error)`.
  Only the outbound list is decoded; every other section passes through raw,
  and unknown outbound fields are merged back by tag. Used by
  `singbox/config/outbounds`, because renames have to be carried into
  selector/urltest members.
- **The whole document** — `config.Service.Save` (raw bytes in, validated,
  promoted). Handlers never call `Manager` directly; `app/architecture` fails
  the build if one does.

There is no typed whole-config write any more: it re-encoded every section
through the pinned schema and silently dropped what a newer core added.

## Dependencies

- **Go**: 1.25.3+
- **HTTP Framework**: CloudWeGo Hertz v0.10.3
- **HTTP Client**: imroc/req/v3 for subscription fetching
- **ORM**: xorm.io/xorm v1.3.11 (XORM ORM framework)
- **Database Driver**: modernc.org/sqlite v1.40.1 (pure-Go SQLite, no CGO required)
- **Scheduler**: github.com/robfig/cron/v3 v3.0.1 (subscription auto-updater)
- **Logging**: go.uber.org/zap v1.27.0
- **sing-box**: Must be installed and accessible (in PATH or via binary_path config)
- **Node**: v22.21.1 (specified in `frontend/.nvmrc`)
- **Frontend**: Vue 3.5+, TypeScript 5.9+, Vite 7+, Tailwind CSS 4+

## API Versioning

**The API path version is NOT the sing-box version, and must not be made to
track it.** It used to try: the prefix was `/api/1.12.12`, which produced three
different answers to one question (directory `v1_12_12`, package `v1_13_0`,
path `1.12.12`).

They version different things and cannot move together:

- The path is an HTTP **contract** version. It changes when this API changes
  shape, and clients must be updated when it does.
- The core version is a **host runtime** fact. It changes when the operator
  upgrades sing-box, with no API change at all.

Routing on the core version is also not implementable — a client would need
the host's version before its first call, but the endpoint reporting it sits
behind the prefix in question — and there is nothing for it to select anyway:
the config CRUD in `app/pkg/singbox/config/sections/` is raw JSON throughout and
delegates validation to the host's own `sing-box check`, so it already works
unchanged across 1.12, 1.13 and 1.14.

Version-sensitive logic is instead confined to the few places that decode
through the pinned `option` schema, and each degrades on its own:

- `app/pkg/diagnostics/dns` walks DNS rules from **raw JSON** (see
  `AttributeRaw`) precisely so a newer core still produces a full ladder.
- `app/pkg/diagnostics/ruleset` falls back to the **installed binary**
  (`sing-box rule-set match`) for a `.srs` this build cannot decode.
- The frontend gates generated field inventories against the shared `/core`
  profile (`useSingBoxVersion` + `isRetired`). DNS and routing use the same
  installed version. [Compatibility](../features/sing-box-version-compatibility.md#71-core-information)
  compares saved paths with installed, running and offline candidate versions.

Current prefixes (`app/routes/apiv1/api_prefix.go`):
- `/api/v1` — the contract. New clients use this.
- `/api/1.12.12` — permanent alias, so existing bookmarks, scripts and LuCI
  integrations keep working. Every route is registered on both by construction,
  not by hand: `RegisterRoutes` declares each route once through a `mirror`.

API surface groups (registered in `routes.go`):
- `/config` — get/update/validate, backup, rollback
- `/nodes/parse` — parse subscription link batch
- `/outbounds`, `/outbounds/batch`, `/outbounds/:tag/members`, `/outbounds/groups`
- `/dns`, `/dns/servers`, `/dns/hosts`, `/dns/rules`. `PUT /dns/rules` (collection, no index) **reorders**, same contract as `PUT /route/rules` below — an `{"order": [...]}` permutation of the current indices. Sending indices rather than rules matters twice as much here: a DNS rule is polymorphic, so re-uploading one would mean the client reproducing sing-box's own decode
- `/dns/probe` (POST) — resolve a domain the way sing-box does and explain the routing. Backed by `app/pkg/diagnostics/dns/`, which keeps three sources separate: the **live answer** comes from sing-box's own Clash API `/dns/query` (so hosts, `predefined` actions and FakeIP all apply — no `dig`, which BusyBox lacks); **attribution** is reconstructed offline and flagged `exact: false` whenever a `rule_set` or other runtime-only condition sits ahead of the decision; **logged_matches** is sing-box's own `dns: match[N]` debug line, which is authoritative. Note `N` is `2*index+1`, not the rule index (`dns/router.go`) — verified against sing-box 1.13.11. The log window is derived by diffing snapshots because only the systemd backend honours `TailLogs`' cursor
- `/dns/probe/stream` (POST, **SSE**) — the same probe, reported phase by phase via `dns.RunStaged`. The phases are where the time actually is: a live query over the Clash API, a fixed 250ms `logSettleDelay`, then (with `compare_servers`) one query to every configured resolver. Streamed, the rule ladder is on screen before the live query returns. **What is deliberately NOT streamed is the per-rule verdict** — `dns.Attribute` walks every rule in one synchronous pass, so pacing the rungs server-side would mean sleeping between them, and a tool whose job is explaining timing must not fake its own. The client paces them and labels it as a replay (`useRuleSequencer`)
- `/traffic/flow/stream` (GET, **SSE**, `?source_ip=&host=`) — the live half of the Overview diagram. One `frame` event per second: per-inbound, per-rule and per-exit bytes/s and connection counts, aggregated from sing-box's `/connections`. **Proxied through the panel rather than opened from the browser** on purpose: the Clash API's WebSockets authenticate with `?token=<secret>` in the URL (browsers cannot set upgrade headers), which writes the secret into every access and proxy log, and needs `external_controller` bound somewhere reachable rather than the loopback it usually is. Here the secret stays server-side, the poll is plain HTTP to loopback, and the browser gets a few KB/s over the panel's own Bearer-authenticated SSE. A rule string the running list does not contain is reported as `unmatched` and lit **by exit only**, never guessed onto a row
- `/runtime/proxies` (GET), `/runtime/proxies/selection` (PUT, admin), `/runtime/proxies/delay` + `/runtime/proxies/group-delay` (POST), `/runtime/connections/stream` (GET, **SSE**), `/runtime/connections` + `/runtime/connections/:id` (DELETE, admin) — the running sing-box, behind the Proxies and Connections pages. Proxied through the panel for the same reason as the traffic stream: the Clash API secret stays server-side. **Outbound tags travel in the request body, never the path** — a tag is free text (spaces, emoji, `|`, sometimes `/`) — which also keeps the prefix free of wildcards that could collide in the Hertz router. A group latency test dials each member **separately** (`proxies.Service.TestGroup`, 10 at a time, 5s each, 90s ceiling) rather than calling sing-box's `/group/{name}/delay`: that endpoint shares one deadline across the whole batch, so dead nodes in an early wave eat the budget of the ones queued behind them — measured on a 94-member group, 51 answered inside 5s and 79 inside 8s, the rest reported as timed out without having been dialled. The client call carries an explicit 100s timeout for the same reason the probe-run call does
- `/route/probe` (POST) — **pre-flight** routing: where a destination *would* go, before a connection exists. The complement to the Clash API's `/connections`, which only reports connections that already happened — the wrong half of the loop when the question is "did my config edit do what I meant, or should I roll it back?". Backed by `app/pkg/diagnostics/route/` + `app/pkg/diagnostics/ruleset/`. Three things it gets right that a naive reading of the rule struct does not: the walk is a **state machine** (only route/reject/hijack-dns terminate; `sniff` and `resolve` match and then change what the rules below them see — and `direct` does NOT terminate, which looks like an upstream oversight but is mirrored, since a diagnostic that silently corrects the engine lies about the config in force); **group semantics** follow `route/rule/rule_default.go` — `rule_set` is an AND item whose own tags are OR'd, while `ip_is_private` and `geosite` join the destination-address group and are therefore OR'd with the domain matchers; and all three fall-through cases are reported separately (`route.final`, first outbound, implicit direct), because collapsing them into "final" sends people hunting for a key that is not in their config. Verdicts stay **tri-state** to the top: a rule that could not be decided clears `exact` and is counted, so a prediction below an undecidable rule is presented as the guess it is. The handler resolves names through sing-box's own DNS router and reads the live `clash_mode`, both optional — on the production config that turns 3 undecidable rules into 1, and naming the sniffed `protocol` turns the last one into an exact answer
- `/inbounds`
- `/route/rules`, `/route/rule-sets`, `/route/final`. `PUT /route/rules` (collection, no index) **reorders**: the body is `{"order": [...]}`, a strict permutation of the current indices, and the rule bodies never leave the server. It sits on the collection path because `/route/rules/:index` already owns the next path segment and a static sibling there collides in the Hertz router. Both endpoints are driven by `frontend/src/shared/ui/useDragReorder.ts` — the reorder mode on the Routing Rules card and the DNS Rules table (drag handle, or arrow keys on a focused handle). Reorder mode is a **batch edit**: the list sorts live during each drag, but nothing is written until Save, which sends ONE composed permutation (Cancel restores the list as it was on entry). Rows must be keyed by `reorder.keyAt(i)`, not by array index, or the FLIP animation (`transition` prop on `<List>` / `<Table>`) has nothing to animate
- `/log`
- `/experimental/{clash-api,cache-file,v2ray-api}`
- `/service/{status,start,stop,restart}`
- `/service/logs` (GET) — the backlog window, and the fallback feed. `/service/logs/stream` (GET, **SSE**) — the same log, pushed. The unary call is seeded first and returns a journald cursor the stream resumes from, so the handover drops nothing and repeats nothing — the one case polling could never get right, since only the systemd backend implements the cursor and the others re-served the same window every tick. Backed by `Backend.FollowLogs` (`app/pkg/singbox/follow.go`): `journalctl -f` on systemd, `logread -f` on procd, and a seek-based poll for a plain `log.output` file. **The two exec-based followers hold a child process open for the life of the connection**, so the handler cancels its context on every return path and `startCommand` kills the child in a `defer` — an ignored write error is one orphaned `journalctl` per closed browser tab. A backend with no log source returns `(nil, nil)`, not an error, and the client falls back to polling
- `/subscriptions` + `/subscriptions/:id/update`. The body carries `official_url` (see "Subscription official link"); a value that is not an http(s) link is rejected with `CodeBadRequest` rather than stored, because it is served back to every client of this API and rendered as a link
- `/subscription-probes/{status,settings}`, `/subscription-probes/:id/{history,nodes,run}` — subscription quality metrics (see `app/pkg/subscription/internal/probe/`). Its own prefix rather than `/subscriptions/...` because that path already owns a `:id` wildcard at the next segment, which a static sibling collides with in the Hertz router — the same reason `/settings/subscription-info-keywords` lives where it does. `history` takes a **named** `range` (1h/6h/24h/7d/30d) rather than free-form from/to, because the server picks the bucket alongside the window: at the 1-minute interval floor a 30-day window is ~43k rows, and a client choosing one without the other is how that arrives unbucketed. Bucket arithmetic is deliberately not a mean of means — availability is `sum(reachable)/sum(total)` so a 100-node run outweighs a 4-node one, latency is weighted by node count, and an all-dead run contributes no latency at all rather than dragging the average toward zero and drawing a dead hour as the fastest one
- `/node-rules` (full ruleset), `/node-rules/{apply,preview,keywords,templates}`, `/node-rules/templates/:id/apply`, `/node-rules/filters[/:id]`, `/node-rules/groups[/:id]` — Outbound Node Rules CRUD + dry-run/apply
- `/scheduler/{status,start,stop,trigger,jobs}` — cron auto-updater control
- `/install`, `/install/task/:task_id`, `/install/status`, `/update`
- `/dashboard/{download,upload}`, `/dashboard/task/:task_id`, `/dashboard/status`
- `/version`, `/version/releases`, `/version/task/:task_id` (read), `/version/update` (admin-only) — app self-update from GitHub releases. `GET /version` includes a `self_update` object (`method`: `tarball`/`opkg`, `automatic`, `architecture`, `feed_provides`, `feed_known`) so the UI offers an action that can actually work
- `/version/prepare-package` (admin-only) — for opkg-managed installs: downloads and sha256-verifies the arch-matched `.ipk` into `/tmp` and returns the install command, **without installing**. Reuses the update Task machinery (poll `/version/task/:id`); the finished task carries a `plan`
- `/version/install-package` (admin-only, `{"task_id"}`) — installs the package a finished prepare task downloaded. It takes the **task ID, never a path**: what is installed as root is then a file this server fetched and verified (and re-hashes before use — it sat in `/tmp` in between; an unverified package is refused and stays manual). The obstacle is that our ipk's `prerm` stops `sing-box-easy` itself, and procd does not stop a service by signalling one pid: it keeps the instance in a cgroup (`/sys/fs/cgroup/services/sing-box-easy/instance1`, checked on iStoreOS 24.10) and can kill the group, so an `opkg install` run as a child of the panel dies mid-transaction. The install is therefore handed to a **detached helper** (`appupdate/ipk_install.go`): a generated `/bin/sh` script (not this binary — the binary is what gets replaced) started with `Setsid`, with its own stdio (the panel's stdout is a procd pipe; inheriting it is a SIGPIPE once procd frees the instance), which moves itself to the root cgroup before running opkg. The helper also owns recovery, since nothing else on the router brings the panel back: whatever opkg did, it ends with the service enabled and running, restoring the previous binary first if the failed install removed it, and restarting the panel if the package was replaced under a process that never stopped. The response is a task already in `restarting`; the **outcome is read from files the helper leaves in `/tmp`** and served as `last_package_install` in `GET /version`, because the process that starts an install is never the one that sees it finish. On the client, "the server answers again" proves nothing (the old panel answers until it is stopped, and again after a failed install), so `features/updates/internal/packageInstall.ts` decides: the helper's result when present, otherwise the running version having changed to the target — the fallback matters because a target release older than this feature reports no result. An observed outage is required only for a reinstall of the same version; requiring it always hung the page on a real router, where the panel is down for ~2s and a 2s probe misses it
- `/init/{status,complete,reset}`
- `/templates/rule-sets`
- `/settings` (GET/PUT) — application settings (`config_versions_keep`). Keys listed in `settings.SecretKeys` (the GitHub token) are stripped from GET responses and are **not writable here** — the credential is only ever issued by device-flow sign-in
- `/subscription-probes/settings` (PUT) — probe interval, per-node timeout, retention days and point cap. Separate from `/settings` because the four are validated as a group and reported back with the resulting storage figure, which the generic endpoint has no shape for. Validated as a group **literally**: `settings.Validate*` are split from `Set*` because each setter commits its own transaction, so validating by attempting the write persisted every field ahead of the one that failed — the client got an error and reasonably assumed nothing had changed. `POST /subscription-probes/:id/run` is synchronous and its client call carries an **explicit 11-minute timeout**: the shared axios default is 30s, but a down node costs the full per-node timeout, so a large dead feed (measured: 103 nodes, 65s) would be aborted by the browser and reported as failed while the server completed it and stored the point. The timeout ceiling is 8s, set by the Clash API client's own 10s request timeout: a longer one would be cut off by the transport before sing-box could answer its 504, turning every slow node into an unexplained error
- `/settings/subscription-info-keywords` (GET/PUT) — the labels that mark a feed entry as account metadata instead of a proxy node (see "Subscription info nodes"). PUT with `{"keywords": []}` clears the override and restores `subscription.DefaultInfoLabelKeywords`. Lives under `/settings` because `/subscriptions` already owns a `:id` wildcard at that path position, which a static sibling would collide with in the Hertz router
- `/github/auth/status` (read), `/github/auth/device` POST/GET/DELETE `:session_id`, `/github/auth` DELETE (admin-only) — GitHub sign-in via OAuth device flow
- `/auth/status` (public) — whether this deployment requires login, plus `system_type` (`openwrt`/`debian`/`unknown`). `server.auth` in app.yml: `auto` (default; login disabled on OpenWrt, enabled elsewhere) / `enabled` / `disabled`. When disabled, `AuthMiddleware` injects a synthetic admin user and the frontend hides login/profile/user management. Deliberately the only host detail exposed pre-auth — the frontend needs it to pick a navigation layout
- `/system/logs` (GET) + `/system/logs/stream` (GET, **SSE**) — the panel's OWN log, the second tab on the Logs page. Same wire shape as the `/service/logs` pair so the viewer swaps a URL instead of branching. Backed by `app/pkg/applog`, an in-process ring buffer filled through a registered zap sink (`applog://ring` in `logger.Init`'s OutputPaths) — **not** journald/logread, because the panel writes only to stdout and where that lands depends on the packaging (journald under an unknown unit name, syslog on procd, or an unrecoverable terminal on a manual install). A ring works identically everywhere and spawns nothing, so unlike the sing-box follower it cannot orphan a child. The cost is stated in the UI rather than hidden: the buffer is the life of the process, so a restart — including a self-update's execve — starts it empty, and a panel that crashed cannot serve the log explaining why. `Ring.Append` sends to subscribers **under the same exclusive lock** the teardown closes them under; releasing between snapshot and send let a closing subscriber be sent to, which panics
- `/system/info` — host details for the Settings "About" card: arch, CPU cores, kernel, distribution, hostname, service backend, the sing-box + sing-box-easy versions, and `disks` (free space on the filesystems the panel writes to). Collected by `app/pkg/platform/sysinfo/`, which degrades every field to a zero value rather than failing. `disks` exists because a full filesystem is otherwise invisible: SQLite cannot create its rollback journal and reports `SQLITE_CANTOPEN` ("unable to open database file (14)"), which names the database and never the disk — reads keep working, so it reads as a permissions bug on the `.db` file. `sysinfo.CollectDisks` statfs's each path and resolves the mount point/device from `/proc/self/mounts` (longest-prefix match, octal-unescaped), collapsing paths that share a filesystem. `database.AnnotateWriteError` wraps the same diagnosis onto write failures, but only after statfs confirms it, so a genuine permission error is never mislabelled. This matters most on OpenWrt, where the root overlay is often a small loop image while terabytes sit mounted elsewhere

## Testing Notes

- Protocol parsers have test files (e.g., `trojan_test.go`); only Shadowsocks/VMess/Trojan parsing is covered today.
- Use `go test -v` for verbose output.
- Test node link formats inside the parser tests serve as documentation for accepted URI shapes.
- The quality prober is covered at three levels: pure aggregation (`subscription/internal/probe/aggregate_test.go`), the store's bucketing and both retention bounds (`store_xorm_test.go`), and the runner against a fake prober (`runner_test.go`, including the not-imported vs not-running distinction). `clashapi/delay_test.go` pins the status-code mapping that decides "down" vs "untestable", and the tag escaping — real tags carry spaces, emoji flags and the ` | subID` suffix, none of which survive an unescaped path segment.
- Frontend logic is tested with `bun test` (`frontend/src/**/*.test.ts`) — the schema curation files, `features/diagnostics/ruleLadder.test.ts`, and the Overview flow diagram's two pure halves (`features/topology/routeTopology.test.ts` for the model, `features/topology/flowLayout.test.ts` for the geometry). Components themselves are untested; add Vue Test Utils if that changes. The diagram pattern is to keep everything testable OUT of the `.vue` file — the model and the layout are plain functions, so the component is markup only.

## Response Envelope Reference

Defined in `app/routes/apiv1/handler.go`. All new endpoints must use these helpers; HTTP status is always 200 and clients branch on `code`.

**Streaming endpoints are the one exception to "one envelope per response"** — and only to the *shape*, not to the rule. An SSE response cannot carry a single envelope, so **each event carries its own**: `data: {"code":0,"data":{…},"msg":""}`. Clients branch on `code` exactly as they do for a unary call, which is what makes a mid-stream failure reportable instead of an unexplained disconnect. Framing lives in `app/routes/apiv1/sse.go`; note `formatSSEFrame` emits one `data:` line per line of payload, because a raw newline inside the JSON (sing-box logs multi-line messages) would otherwise end the frame early and the client would silently drop the event.

Clients read these with `fetch()` + `ReadableStream` (`frontend/src/shared/runtime/stream.ts`), **never `EventSource`**: it cannot set headers, and auth here is `Authorization: Bearer` from localStorage. Passing the token as a query parameter instead would write a live session credential into every access log and `Referer` on the path.

```go
type Code uint8
const (
    CodeSuccess         Code = iota // 0
    CodeBadRequest                  // 1
    CodeNotFound                    // 2
    CodeInternalError               // 3
    CodeValidationError             // 4
    CodeConflict                    // 5
    CodeUnauthorized                // 6
    CodeForbidden                   // 7
    CodeServiceError                // 8
    CodeConfigError                 // 9
    CodeOperationFailed             // 10
)

type BasicResponse[T any] struct {
    Code Code   `json:"code"`
    Data T      `json:"data"`
    Msg  string `json:"msg"`
}

// helpers
respOK(ctx, c, data)                 // code=0, msg="success"
respErr(ctx, c, CodeBadRequest, msg) // data=nil
```

Note: `app/routes/handler.go` (the older non-versioned `ListNodes`) still uses raw `c.JSON()` with HTTP 400/500. Treat that as legacy — new code goes under `apiv1/` with the envelope.

## Important File Paths

- `main.go` - Entry point, loads config and starts server
- `app/svr.go` - Application initialization, database setup
- `app/pkg/database/` - Database initialization, migrations, and JSON import
- `app/routes/apiv1/routes.go` - API route definitions
- `app/pkg/singbox/config/types.go` - sing-box config struct definitions
- `frontend/src/app/router/index.ts` - Frontend routing configuration
- `frontend/src/shared/runtime/http.ts` - Shared Axios client (`baseURL: /api/v1`, from `shared/runtime/apiBase.ts`)
- `frontend/vite.config.ts` - Dev server proxies `/api` → `http://localhost:5100`
- `bin/app.yml` - Local dev config used by `./dev.sh` (port `5100`, db in `./bin/`)
- `doc/API_v1.13.0.md` - Complete API documentation (Chinese)
- `doc/DATABASE_MIGRATION.md` - Database migration guide
