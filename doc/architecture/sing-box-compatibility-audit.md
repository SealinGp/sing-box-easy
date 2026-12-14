# Supporting sing-box 1.14 and later

**Decision proposal · 14 December 2026** · Panel source `cfe8e79` · Live panel v1.27.1 on Debian, reporting core 1.14.0.
The deployed panel and this branch are separate evidence. The tests below used synthetic inputs on macOS arm64.
No device configuration, core version or service state was changed.

**Keep Vue and the Go service. Prioritize correct diagnosis and safe changes ahead of more form fields.**
Support is a property of an operation on a particular build. An operator needs four answers.

1. Can the panel read and preserve this configuration?
2. Can this editor make the requested change without breaking a dependency?
3. Will this binary accept it, start, and keep the intended traffic path working?
4. What evidence ties the running behavior to the saved configuration?

A single version range cannot answer all four. A successful check, a saved file, a healthy process
and a successful user request are different observations.

## The first migration to ship

In the live Logs view (`/dashboard/logs`), 51 of the 300 displayed rows
were the same remote rule-set `download_detour` warning, from 51 distinct process IDs near service starts
(9–14 December, UTC+8). The rule-set list
and the panel's config response showed **26 remote definitions using one bare direct outbound**,
one local definition, no HTTP clients and no explicit default HTTP client. A TUN stack selection
was also present. Only aggregate facts are retained here.

The [CLI reporter](https://github.com/SagerNet/sing-box/blob/v1.14.0/experimental/deprecated/stderr.go)
deduplicates by feature per manager. One startup warning can represent 26 definitions. These rows
do not establish why the process restarted, whether a download failed or whether traffic was interrupted.
Correlate restart requests with subscription jobs, manual activity and service-manager exits separately.

[Upstream documents replacement by `http_client`](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/configuration/rule-set/index.md#http_client)
and [scheduled removal in 1.16](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/deprecated.md).
**Treat this as an upgrade blocker for 1.15.0-beta.1 under normal CLI defaults.** Its
[impending-deprecation policy](https://github.com/SagerNet/sing-box/blob/v1.15.0-beta.1/experimental/deprecated/constants.go)
and [stderr handler](https://github.com/SagerNet/sing-box/blob/v1.15.0-beta.1/experimental/deprecated/stderr.go)
can stop the process one minor release before removal. Stable 1.15 behavior remains unverified.

### Why a mechanical rename can cause an outage

[`check`](https://github.com/SagerNet/sing-box/blob/v1.14.9/cmd/sing-box/cmd_check.go) constructs a box and closes it.
[Remote rule sets resolve their transport at startup](https://github.com/SagerNet/sing-box/blob/v1.14.9/route/rule/rule_set_remote.go).
Only the old path opts out of the [empty direct check](https://github.com/SagerNet/sing-box/blob/v1.14.9/common/dialer/detour.go).
An empty client object also falls through to the default. With no explicit client that can change the
download path to the default outbound and trigger a second deprecation.

| Synthetic remote rule-set configuration | `check` on all 11 builds | Fresh start on 1.14.0–9 | Fresh start on 1.15.0-beta.1 |
| --- | --- | --- | --- |
| Legacy detour to plain direct | Pass | Warning | Fatal |
| Both legacy and nonempty new client | Pass | Conflict | Conflict |
| Inline `http_client.detour` pointing to plain direct | Pass | Fetch failed | Fetch failed |
| Inline detour to direct with a configured timeout | Pass | Fetched | Fetched |
| No client or `{}`, no configured default | Pass | Implicit-client warning | Fatal |
| Inline `{"engine":"go"}` | Pass | Fetched | Fetched |
| Shared named Go client, no detour | Pass | Fetched | Fetched |

### Proposed change for this configuration

After repairing the panel readers below, offer one reviewed change. Add a uniquely named client
under top-level `http_clients` and reference it from each affected remote definition.
This example shows only changed fields. Keep every URL, tag, interval, format, initial path,
unrelated field, the local definition and the direct outbound itself.

```diff
+ "http_clients": [{ "tag": "rules-direct", "engine": "go" }]

  // Inside each affected route.rule_set entry
- "download_detour": "<existing bare direct tag>"
+ "http_client": "rules-direct"
```

A string names a [shared HTTP client](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/configuration/shared/http-client.md). The client can in turn select an outbound.
The [first client becomes the default](https://github.com/SagerNet/sing-box/blob/v1.14.9/common/httpclient/manager.go)
when `route.default_http_client` is unset. Preview this side effect and all implicit consumers.
Offer the tested inline form where an operator wants no new global default. Never silently change an existing default.
Preserve configured outbound or proxy intent separately. If the client already exists with different settings,
both fields coexist, or the target cannot be resolved, require a choice. Never rewrite the similarly named
`experimental.clash_api.external_ui_download_detour`.

I tested 26 synthetic remote definitions referencing one named client. All 11 builds fetched all
26 resources from a loopback HTTP server and started without warnings. The device's real URLs,
TLS, DNS bootstrap, policy routing and cache behavior remain untested. Validate those on a disposable
Debian environment with the same build and privileges. Verify cold and warm starts, successful refresh,
representative DNS and route outcomes, and a rollback rehearsal before deployment.

## Compatibility matrix

I compared [upstream release tags](https://github.com/SagerNet/sing-box/releases) in a separate clone,
including all ten stable 1.14 patches and 1.15.0-beta.1. I ran the installed 1.14.0 binary
plus ten Darwin arm64 release archives verified against GitHub's published SHA-256 digests.
The [per-build results](sing-box-compatibility-results.csv) use synthetic inputs. Each column represents one fixture. “Fail” records a rejected input or startup failure, including intentional negative controls.

| Boundary | What changed | Consequence for this panel |
| --- | --- | --- |
| [1.13 → 1.14.0](https://github.com/SagerNet/sing-box/blob/v1.14.0/docs/changelog.md#1140) | Added JSON Schema, HTTP clients, rule-set expansion, response-based DNS and host matchers. Legacy DNS server syntax was removed. | Import older files with a migration preview. Preserve advanced fields. Examine DNS behavior even when the syntax still passes. |
| [1.14.0–3 → 1.14.4](https://github.com/SagerNet/sing-box/commit/b6fc3a486355f4298dabd9b99083848c00db081b) | Unimplemented `action: direct` stopped parsing. Outbound `type: direct` remains valid. | The existing retirement gate is useful. Ask what traffic should do before replacing a formerly ineffective action. |
| [1.14.4 → 1.14.5](https://github.com/SagerNet/sing-box/compare/v1.14.4...v1.14.5) | Missing route targets started failing `check` in the fixture. Route action `fallback_delay` changed from integer to duration. | 1.14.5 and .6 reject the number. The panel switches to a duration control only at .7. Fix the .5–.6 gap. |
| [1.14.6 → 1.14.7](https://github.com/SagerNet/sing-box/commit/cb61eae7545ce3c3a97fa0574f22a8010b444330) | Numeric delay became readable again alongside duration strings. The published schema remained identical. | Read both and write duration strings on .5+. Convert 300000000 ns to `"300ms"`. Never infer milliseconds from a bare integer. Scope this to route actions. |
| [1.14.8–9](https://github.com/SagerNet/sing-box/compare/v1.14.7...v1.14.9) | Same published schema, runtime fixes including shared rule-set watchers and sniffing changes. | Keep behavior and lifecycle tests even on a zero schema diff. |
| [1.15.0-beta.1](https://github.com/SagerNet/sing-box/blob/v1.15.0-beta.1/docs/deprecated.md) | Numeric delay warns. TUN `stack` is deprecated with build-dependent behavior. Both target 1.17 removal. New endpoint and DNS types also appear. | Separate preview readiness from stable support. Review the observed stack setting and build tags before any change. Test TUN routing, UDP and DNS separately. |

The ten stable tags contain just **three** distinct `docs/schema.json` Git blobs
(.0–3, .4, .5–9). [The 1.14.7 decoder](https://github.com/SagerNet/sing-box/blob/v1.14.7/option/rule_action.go)
illustrates why a schema diff alone misses compatibility changes. Deprecation descriptions,
links, enforcement phases and removal dates can also change independently.

**Test design.** Each core saw 16 check fixtures, eight corresponding startup cases, the 26-set batch,
a valid multi-tag remote template and three DNS queries. Each start used an isolated process with
synthetic data, loopback downloads and no TUN. A successful download case required a request and a
startup log. DNS used a temporary authenticated loopback Clash listener and three static hosts records.
The matrix covers these cases only. Other OS builds, service managers and privileged networking require
their own coverage.

**Reading the CSV.** The `_check` and `_run` columns distinguish validation from cold startup.
`multi_tag_check` is a deliberately invalid inline definition. `multi_tag_remote_check` uses two tags
and a URL containing `{tag}`. `dns_cache` sets `dns.independent_cache` to true.
`simple_replace` copies a plain direct tag into `http_client.detour`. `configured_direct` adds
`connect_timeout: "4s"` to the target outbound. `shared_26` is the proposed named-client batch.
The delay pair uses `action: "route-options"` with `300000000` and `"300ms"`.
The three DNS rules match `0.example.test` through `2.example.test` in order and share a hosts server.
No deprecation opt-ins were supplied.

## Where this branch works and where it breaks

| Area | Keep | Change |
| --- | --- | --- |
| Storage | [ConfigDocument](../../app/pkg/singbox/config/document.go) preserves raw JSON. Section edits, reference checks, staging, core validation, history and atomic rename are good foundations. | `json.Valid` rejects commented config accepted by the binaries. Declare strict JSON support. Offer reviewed import for JSON with comments, preserve original bytes and show any loss. [History failures](../../app/pkg/singbox/config/version.go) currently only warn. Require a verified rollback artifact for migration. |
| Version identity | [Core adapter](../../app/pkg/singbox/core/core.go) uses the configured executable. [API](../../app/routes/apiv1/config_handler.go) exposes seven feature switches. | `supported` covers 1.12.12 through 1.14.x by arithmetic. Numeric comparisons collapse prereleases and enable 1.14 features even on unknown later majors. Successful validation discards warnings. The adapter injects a legacy environment flag. Record the actual service environment policy and preserve diagnostics. |
| Forms | [Field inventories](../../cmd/gen-option-schema/versions.go), curated controls and localized labels remain useful. DNS evaluation and source matchers have explicit gates. | [Go module](../../go.mod) pins 1.12.12. [System version cache](../../frontend/src/shared/system/useSingBoxVersion.ts), per-page `/core` reads and [patch tests](../../frontend/src/schemas/routeRuleActionFields.ts) can disagree. The [rule-set editor](../../frontend/src/features/routing/internal/useRuleSetEditor.ts) still writes `download_detour`. [Cache settings](../../frontend/src/features/experimental/CacheFileSettings.vue) still offer `store_rdrc`. |
| Interdependent edits | [Managed rule-set rename](../../app/pkg/trafficpolicy/rename_set.go) covers nested route and DNS rules, TUN lists and managed metadata. [Policy commits](../../app/pkg/trafficpolicy/service.go) compare revisions and journal before/after hashes. | [Delete preview](../../app/pkg/singbox/config/sections/raw_ruleset_refs.go) walks a narrower set. [Reference checks](../../app/pkg/singbox/config/reference_check.go) track the legacy detour but miss HTTP-client references. [Rule edits](../../app/pkg/singbox/config/sections/route.go) use mutable array indices. |
| Runtime | [Service lifecycle](../../app/pkg/singbox/service.go) now derives OpenWrt plans from raw bytes. Subscription [refresh](../../app/pkg/subscription/auto_updater.go) batches restarts. | The [older host-plan note](../features/sing-box-1.14-host-plan-compatibility-gap.md) predates this change. Log path discovery still calls the broader typed `GetRuntimeConfig`. Read only `log.output`. Correlate saves, jobs, restarts and readiness by revision. |
| Diagnostics | [Traffic aggregation](../../app/pkg/traffic/aggregate.go) retains unmatched exits. [DNS](../../app/pkg/diagnostics/dns.go) walks rules as raw JSON. | [Route](../../app/pkg/diagnostics/route.go), [dual-stack](../../app/pkg/diagnostics/dualstack.go) and [rule-set lookup](../../app/pkg/diagnostics/ruleset_loader.go) still depend on pinned decoders. Preserve partial results and identify unsupported fields at their actual paths. |

### Two reproducible failures to fix first

**DNS attribution can confidently identify the wrong rule.** [1.12.12](https://github.com/SagerNet/sing-box/blob/v1.12.12/dns/router.go#L135-L146)
printed `2i+1`. [1.14](https://github.com/SagerNet/sing-box/blob/v1.14.9/dns/router.go#L291-L310)
uses zero-based indices. All 11 tested binaries logged `match[0]`, `match[1]`, `match[2]`
for three queries matching consecutive rules. The actual [panel decoder](../../app/pkg/diagnostics/dns/logmatch.go)
returned `-1, 0, -1`. For the second query the verifier returned true for rule zero
because both descriptions began with `domain=`. [Timeline](../../frontend/src/features/diagnostics/internal/DnsProbeTimeline.vue)
and [flow](../../frontend/src/features/diagnostics/internal/DnsRuleFlow.vue) can promote the last match even when evidence is ambiguous.

Select the decoder from the **running** build. Keep the original index, logger and message.
Use one confidence decision for both views. Require correlation to the query, loaded revision,
matching rule identity and compatible action. A matching condition key is insufficient.
Show multiple ordered decisions for evaluate/respond. Concurrent queries, unknown versions,
rotation or an unverified loaded revision must never produce a confirmed rule based on timing alone.

**The official migration can disable diagnosis.** In a disposable Go harness the current manager
validated a remote rule set with `http_client: {"engine":"go"}` using core 1.14.0.
[GetConfigSubset](../../app/pkg/singbox/config/section_document.go) then failed on `http_client`
for both the route probe and rule-set loader projections. Narrowing to `route.rule_set` still includes that field.
The route probe returns an error, dual-stack loses its prediction and rule-set evidence can disappear.
Project matching inputs independently of download settings. Carry unsupported matchers as *unknown*.
Do not drop a condition and let a narrower rule become a catch-all.

Two additional checks illustrate the scope.

- A [multi-tag remote template](https://github.com/SagerNet/sing-box/blob/v1.14.9/option/rule_set.go#L63-L123)
  with `{tag}` passed all cores. The panel's typed subset rejects the array. The [form type](../../frontend/src/shared/config/routeConfig.ts) and add path expect a string. Track the source definition and each expanded tag. Disable unsafe edits until the UI can preview splitting one member from the template.
- A valid `mdns` server passed all core checks and failed the panel's [structured add](../../app/pkg/singbox/config/sections/dns_validation.go).
  Comparing local 1.14.0 `sing-box schema` type discriminators against generated inventories also found
  missing `cloudflared` and `snell` inbounds, `bridge`, `naive` and `snell` outbounds, and
  `openconnect`, `openvpn` and `resolved` DNS types. This is a schema comparison. Build stubs and
  platform constraints still require runtime checks.

## Target architecture

```text
installed / running / candidate core ──► build profiles + compatibility rules
                                                    │
raw config + managed data ──► indexed references ──► change plan + findings
                                    │                      │
subscription / editor / migration ──┘               validate and commit
                                                           │
observed connections + logs ◄── applied revision ◄── activate and verify
```

### One build profile, many consumers

Extend `GET /api/v1/core` without breaking its current clients. Keep the HTTP contract version independent.
Return separate installed, running and candidate identities where known. Include full SemVer, prerelease,
OS/arch, reported build tags, binary fingerprint, schema fingerprint, tested operations and evidence source.
An upgraded executable may differ from the running process. Unknown remains explicit until observed.

Use the installed [`sing-box schema` command](https://github.com/SagerNet/sing-box/blob/v1.14.9/cmd/sing-box/cmd_schema.go)
once per binary identity with a timeout and size limit. Cache a normalized metadata index.
Use reviewed release snapshots for offline upgrade previews. Never execute a user-submitted binary or accept
an arbitrary path through a preview request. [`x-tag-reference` annotations](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/schema.json)
seed typed edges. The 1.14.9 published schema has 170 annotations across seven namespaces.
It omits `download_detour` and other legacy fields, so retain explicit legacy readers.

Use one versioned catalog with feature ID, affected paths, applicability predicate, accepted input,
preferred output, warning/fatal/removal milestones, build exceptions, evidence links and fixture IDs.
Generate **candidates** from schema, [deprecation notes](https://github.com/SagerNet/sing-box/blob/v1.14.9/experimental/deprecated/constants.go)
and tag diffs. Review runtime call sites and reproduce changes before publication.
The browser reads one shared profile, refreshed on startup, core replacement, service restart or detected drift.
A failed lookup must preserve drafts and unknown fields. Offer raw inspection and validated edits where safe.
Keep older supported deployments readable. Concentrate new automation on tested 1.14+ operations.

### One change planner for the whole lifecycle

1. **Index** the raw source document without reserializing through a complete Go option struct.
   Track typed namespace, source pointer, stable owner identity and revision. Cover groups, selector defaults,
   dialer detours, inbound injection, endpoint targets, DNS resolvers, evaluate/result pairs, nested matchers,
   rule sets, TUN lists, HTTP clients, certificate providers, subscriptions and generated policy blocks.
2. **Plan** create, rename, delete, refresh, migration and rollback using the same graph. Follow reverse references,
   show downstream effects, detect cycles and empty groups, and distinguish explicit from inherited defaults.
   Edit generated content at its owner. Block destructive operations if an opaque extension may hold a relevant dependency.
   A subscription node rename must update its group and any direct references together. Never guess a replacement for a deleted final target.
3. **Validate** the whole candidate with structural checks, graph checks, the exact core and any required startup-only rules.
   Return structured findings even on exit zero. Record phase, severity and redacted output. Check current and target
   cores for an in-place upgrade. When their allowed forms do not overlap, use a staged binary/config pair with recovery.
4. **Commit** by opaque plan ID, document and metadata revision, candidate digest and binary fingerprint.
   Recheck under the existing mutation lock. Reject stale plans and offer a fresh diff. Serialize competing subscription jobs.
   Persist a verified backup and journal intent before replacing the file. Reuse the existing history and policy recovery mechanisms.
5. **Activate separately.** Expose saved, pending activation, starting, verified, failed and rolled-back states.
   Reconcile against service PID/start time, observed configuration identity when available, DNS, rule-set freshness,
   selected outbound and host integration. Keep last-applied confidence explicit for external restarts. If activation
   fails, restore the previously verified pair and host state only when no newer revision intervened. Bound retries,
   preserve the failure evidence and provide manual recovery if verification fails.

Proposed API additions are `GET /compatibility/findings`, `POST /changes/plan`,
`POST /changes/:id/commit` and `POST /changes/:id/activate` under `/api/v1`.
Bind plans to the requesting operator, expire them, authorize writes separately, and redact URLs,
credentials, certificate material and raw subscription data. Keep the sensitive candidate on the server.

## What operators should see

**Configuration → Compatibility** is the durable home. Show a count of distinct unresolved findings
next to Configuration, a short summary on Overview, a link from each matching log line and the same
review before a core update. Keep routine editing available when the issue only affects a future target.

| Example finding | Primary action | What the operator sees before committing |
| --- | --- | --- |
| Remote downloads · 26 definitions · 51 log events | Review together | Active 1.14 warning, tested beta startup failure, scheduled 1.16 removal, exact affected definitions, shared versus inline choices and default impact |
| Explicit TUN stack · found in config | Review before 1.15 | [Stack change](https://github.com/SagerNet/sing-box/blob/v1.15.0-beta.1/docs/migration.md#migrate-tun-stack), build tags and routing tests. No automatic removal. |
| DNS address filters, legacy strategy or mixed query modes | Simulate representative queries | [Whole DNS behavior](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/migration.md#ip_version-and-query_type-behavior-changes-in-dns-rules), including internal lookups and rule-set contents. Require review of rule order, fallback and answers. |
| Cache changes | Choose retention policy | [`store_dns` persists more data than `store_rdrc`](https://github.com/SagerNet/sing-box/blob/v1.14.9/docs/migration.md#migrate-store_rdrc). Explain disk and privacy impact. Review independent cache separately. |

Recompute findings from config on load, after every change and before an upgrade. Enrich with bounded
log evidence from the correct process. Group by feature and build, attach distinct paths and track first/last
seen, count and revision. Never infer an affected object count from log count. Keep unknown warnings as
unclassified evidence. Clearing the log view must not resolve an active finding. Mark it resolved when the
offending shape is gone and required activation checks pass. Retain history for rollbacks.

**Troubleshooting starts on the affected connection.** Provide a single “Trace this connection” drawer
with the original time, device, inbound, domain/IP, DNS answers and resolver, matched route and rule set,
selector → actual exit → owning subscription and last refresh. Include the nearest config diff and restart.
Label each step observed, predicted, ambiguous or unavailable. Keep current routing simulations separate from
historical events. Show a next test at the first uncertain step. Missing DNS evidence may be a cache hit,
client-side resolution or insufficient logging. Do not claim a cause from timestamps alone.
Keep collection bounded and avoid durable destination history by default.

**Editing starts where a dependency is selected.** In Rule Sets offer “Direct”, “Via outbound”,
“Shared HTTP client” and an explicit inherited choice showing the resolved client. Permit creation in
the picker, restore keyboard focus on return and retain the original draft. Show dependent settings only
for the chosen mode. Preview the effective download route separately from traffic matched by the set.
Provide a grouped diff, readable validation errors beside the affected item, and separate Save and Activate actions.

**Keep Vue 3.** The defects reproduced here occur in version interpretation, Go decoding, lifecycle checks
and confidence display. Reuse [feature boundaries](frontend-modules-plan.md), Pinia, Vue Router,
the workspace draft model and shared selectors. Consider a Preact experiment only if a measured constraint
remains after profiling a production screen on a representative device. Compare bundle transfer,
time to interaction, peak memory, keyboard behavior and draft preservation before funding a rewrite.

## Delivery order and release gates

| Priority | Deliverable | Exit condition |
| --- | --- | --- |
| P0 | Correct DNS attribution and confidence. Replace broad diagnostic decoders with narrow projections. Fix delay controls. | Adjacent same-key rules, overlapping queries and old logs cannot generate false confirmation. A migrated rule set keeps route, DNS and dual-stack evidence available. |
| P1 | Central profile and read-only Compatibility view. Show upgrade impact and link log evidence. | 51 events yield one download finding with 26 locations. A valid old file stays readable and a new build invalidates the profile. |
| P2 | Remote client editor, graph-backed migration preview, backup and guarded activation. | Cold and warm downloads, failure recovery, stale plans, selector changes and unrelated-field round trips pass on target Linux builds. The migration is idempotent. |
| P3 | Reuse planning for subscription reconciliation, DNS, inbounds, outbounds and policies. Deliver the trace drawer. | Every affected consumer is accounted for or the action stops for review. Saved and active revisions remain distinguishable across restart and rollback. |
| P4 | [Automated release testing](../features/release-matrix.md) | Stable boundaries run on pull requests, every reviewed patch gates releases, and new upstream tags produce a review report. |
| P5 | [Guided migrations](../features/guided-migrations.md) | Eligible findings include field diffs, validation and separate save and activation steps. Unsafe recovery stays manual. |
| P6 | [Connection checks](../features/dependency-review-and-tracing.md) | The trace distinguishes observed traffic, the latest exit test, live DNS and a fresh route prediction. |
| P7 | Compatibility filters and editor navigation | Operators can filter findings, jump to the matching saved JSON revision and keep an open draft intact. |

For each upstream release, run an isolated comparison of tags, schema and deprecation call sites.
Pin executable digests and record build traits. Gate changes with supported boundary builds (.0, .4,
.5, .6, .7 and latest stable), run all patches on release, and keep prereleases advisory.
Test parse → edit one unrelated field → validate → save → start → probe → rollback.
Include fixtures for missing tags, circular references, unknown fields, multi-tag templates, unsupported builds,
stale indices, partial journal writes and loss of connectivity. Use disposable Debian/systemd and OpenWrt/procd
targets for privileged tests. Never run a customer config as a second core on a live router.
The [panel CI](../../.github/workflows/ci.yml) and [core matrix](../../.github/workflows/compatibility.yml) run separately.
Publish per-operation results with date and build instead of inferring support from a passing Go build.
