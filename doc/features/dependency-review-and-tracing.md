# Configuration dependencies and connection traces

## Review a tag before editing

Open **Compatibility → Configuration dependencies**. Choose an outbound or
endpoint, inbound, or DNS server. The list shows direct references, indirect
uses through other objects, and defaults inherited from list order. The same
tag can belong to different namespaces. For example, an inbound detour refers
to an inbound, while an HTTP client detour refers to an outbound.

1. For a manual tag, choose **Rename and update references**. Review the
   paths, including any implicit defaults that will become explicit, and
   the current choices of affected live selectors.
2. **Validate and preview** checks the candidate with the installed core.
   **Back up and save** verifies a history snapshot and saves the reviewed
   revision. **Restart and verify** is a separate action. These operations
   reuse the [guarded migration workflow](remote-download-migration.md).
3. For a subscription, node rule or traffic policy dependency, edit the
   owning object first. If an unknown field contains the tag, inspect that
   field before continuing. The panel never substitutes arbitrary strings.

The rename workflow uses the existing release allowlist of stable 1.14.0
through 1.14.9 binaries with a known fingerprint. A new build requires review.
The plan is bound to its creator, expires after ten minutes and is invalidated
by changes to the file, binary, ownership metadata or observed service state.
Only administrators may save or activate it.

## Other writes

- Subscription refresh and deletion compute changes inside the configuration
  lock. A provider display name change follows an unambiguous, unchanged
  protocol and option set. A host shared with a feed does not establish
  ownership. Legacy matches also require matching options. Opaque owned
  nodes and ambiguous renames stop reconciliation.
- Proven renames retain their array position. Groups, selector defaults and
  direct consumers change in the same candidate. A removal may prune group
  membership. A dangling direct reference or lost implicit route requires
  review. Set an explicit surviving default before deleting its former target.
- DNS, inbound, outbound, raw and policy writes use the same dependency
  checks. Existing invalid references remain repairable. A missing member,
  newly created cycle, invalid selector default or DNS response used before
  evaluation blocks the edit. The installed core still validates saves.
- The DNS and routing editors send the ordered rule revision with indexed
  edits, deletions and reorders. The server checks `If-Match` under the write
  lock. Older API clients that omit this header lack stale-index protection.
- Existing editors and subscriptions retain their own save and restart
  behavior. Only explicitly planned changes use the separate activation step.
  History restore checks managed ownership and records the restored revision.
  It retains the existing recovery behavior of skipping a core executable check.

## Trace this connection

In **Connections**, expand a live or recently closed row and choose **Trace
this connection**. The drawer keeps the sampled time, device, inbound,
destination, rule and selector chain even if the live row disappears.

- **Observed** values come from the selected row. **Predicted** links use
  current evidence, such as the exit tag's subscription suffix. A refresh
  after the connection began makes attribution uncertain.
- A rule position requires exactly one matching runtime description, the
  same rule count, an unchanged launch revision and a connection that began
  during that process lifetime. Listed rule sets are candidates for a match.
- DNS evidence is **ambiguous**. Matching answers come from at most 400
  recent log lines. Resolver candidates require a matching query, action
  and answer under the same log ID. A DNS log ID cannot establish which
  connection used an answer. Missing evidence can reflect caching, client
  resolution or insufficient logging.
- **Next check** points to the first uncertain step. Diagnostics and route
  simulation use the current configuration. Opening a trace does not send
  requests to the destination.

**Compare with current behavior** offers separate checks for the captured
destination. DNS queries use the observed address family when available and
leave upstream comparison off. A DNS answer can change through rotation,
FakeIP or cache expiry. The route prediction passes the observed address
alongside the hostname to avoid resolving a different target. It also uses
the original network, port, source and inbound tag when available.
The comparison uses the first hop selected by routing. A later selector
decision can still change the exit.

The subscription step includes the latest test of the exact exit tag and
the provider aggregate. A missing, skipped or failed test has a distinct
state. The panel omits samples collected before a provider refresh or before
the current subscription was created. Opening the drawer does not schedule
a new sweep. Results can postdate the observed connection.

**Configuration now** compares the saved file with the last observed launch.
A matching executable, config path, PID and process start are required. An
unobserved restart, unacknowledged reload or missing evidence leaves the
active revision unknown. An outside reload that preserves the process can
escape detection. A matching launch alone cannot establish traffic health.

The historical section uses the last panel change and lifecycle event at or
before the connection start. **Changed fields** summarizes up to 12 paths
for that change. The history link opens the retained backup against the
current editor, which may include later changes. The `.revisions` file
beside the configuration retains at most 64 events plus the last launch
identity. It stores fingerprints, allowlisted paths, backup IDs and process
timing. No trace destinations, log lines or configuration values are added.
Existing backups and core logs keep their own retention policies.

## API and verification

- `POST /changes/impact` accepts `kind` and `tag`. The response includes
  the document revision, consumers, managed owners and opaque-field flag.
- `POST /changes/plan` accepts `mode=rename`, `kind`, `source`, `name`
  and `revision`. Use the existing commit and activation endpoints.
- `GET /changes/revisions` reports saved and launch evidence.
- `POST /runtime/connections/trace` accepts a bounded snapshot with `start`
  in Unix milliseconds, `host`, `destination_ip`, `exit` and `rule`.
- `POST /route/probe` accepts an optional `destination_ip` alongside
  `destination`. Invalid addresses and conflicting literals are rejected.

Run `go test ./...` and the frontend checks described in the repository
guidelines. The [isolated Linux procedure](remote-download-migration.md#linux-verification)
also exercises process recovery, revision persistence across panel restarts,
selector drift and renames. Its network is limited to loopback fixtures.
