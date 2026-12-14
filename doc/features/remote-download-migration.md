# Remote rule-set downloads

## Operator workflow

1. In **Compatibility → Remote download migration**, select the current
   download outbound. Each preview covers all remote definitions using that
   detour. Expand the references to see which DNS, routing and TUN settings
   consume the sets. Traffic matched by a set keeps its own routing rules.
2. Use an existing named HTTP client with the same path, create a shared Go
   client, or use an inline client. The first shared client becomes the default
   when there is no configured default. Review the affected implicit downloads
   and acknowledge that change, or choose inline to leave the default alone.
3. **Validate and preview** runs the installed core against a temporary file.
   Review the field changes, warning count, and any live group selections.
   A plain direct outbound becomes a Go client without a detour. Configured
   direct outbounds and proxy targets keep their detours. Resolve conflicting
   options in **Route → Rule Sets** before planning a batch.
4. **Back up and save** stores the previous bytes in configuration history,
   reads them back for verification, and atomically replaces the saved file.
   The service keeps running with its previous settings. Follow the backup
   link to compare that exact version with the open configuration editor.
5. **Restart and verify** can interrupt connections. It requires a separate
   confirmation. A successful check means a fresh stable process matched the
   installed executable and configuration path. The panel can validate and
   restore a single document, so it refuses a process using multiple config
   files. With a configured Clash API the panel also checks the core version and affected selectors. Verify DNS,
   rule-set freshness and actual traffic in Logs and Diagnostics. An affected
   selector or URL test group requires a reachable controller for verification.
6. On failure the panel attempts one recovery if the current file, executable,
   policy metadata and service identity permit it. It restores the backup
   and attempts to restore the prior running or stopped state. If recovery is
   inconclusive, inspect the logs and compare the indicated backup before
   using configuration history to restore it. Save any newer work first.
   An interrupted service operation requires manual verification.

In **Route → Rule Sets**, the HTTP client picker can create a named client
without submitting the surrounding rule set. This is a separate saved change
with its own backup. Canceling the rule-set draft leaves the saved client in
place. Changing the saved document supersedes an older pending activation.
Use the panel's normal service controls after completing further edits.
Definitions with several tags remain intact in the batch migration. Use the
JSON editor for individual changes to those definitions.

## Contract and safeguards

The installed profile exposes `compatibility.download_clients`. Guided writes
require a fingerprinted stable release in the compatibility catalog (1.14.0
through 1.14.9). The 1.15 beta remains an offline comparison target in the UI.

| Endpoint under `/api/v1/changes` | Purpose |
| --- | --- |
| `GET /options` | Get the document revision, detour groups, targets, clients and effective default. |
| `POST /plan` | Send `revision`, `source` and mode `inline`, `create` or `existing`. Named modes take `name`. Mode `client` takes a name and optional detour to create just a client. |
| `POST /:id/commit` | An administrator saves a plan they previewed. Set `accept_default` when the plan introduces a default. |
| `GET /current` | Reconcile the requesting operator's most recent journal entry with the current file and service. |
| `POST /:id/activate` | The same administrator initiates restart, verification and conditional recovery. |

Plans are held in memory for ten minutes and expire on panel restart. An
already migrated source produces no edits and no commit ID. Before saving,
the server rebuilds the candidate under the document lock and checks both
hashes, the binary fingerprint, policy revision and service observations.
The diff includes tags and known paths. URLs, headers, full candidates and
raw validation output stay out of the preview. JSON object ordering and
whitespace may change. Unknown properties and numeric precision survive.
Duplicate keys block the operation. The rule-set editor also sends a per-item
`If-Match` on updates to reject a stale dialog after migration.

The panel keeps one recovery record alongside the config in
`<config path>.download-change`. It records hashes, backup ID, operator and
service observations. After an interrupted save, exact file hashes distinguish
pending activation from a failed or superseded save. The journal contains no
backup bytes. A missing or altered history entry blocks activation. A changed
file, process, selector or executable invalidates the reviewed operation.

## Linux verification

On 2026-12-14, the opt-in tests ran with official Linux ARM64 binaries in a
disposable Podman container with no external network, a private PID namespace
and loopback fixtures. The download test checked all 26 cold downloads, warm
cache reuse, scheduled refresh and a static DNS answer. The process test
injected HTTP 503, checked byte-exact rollback and service recovery, verified
a subsequent successful activation and rejected a changed live selector.

| Releases | Download and DNS | Process recovery and selector drift |
| --- | --- | --- |
| 1.14.0, 1.14.4, 1.14.5, 1.14.6, 1.14.7, 1.14.9 | Passed | Passed |
| 1.15.0-beta.1 | Passed on migrated data | Outside the write gate |

To repeat, build the tests with `CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go test -c -o changes.test ./app/pkg/changes`.
Copy that executable and trusted `sing-box-<version>` binaries into `/qa`
inside an empty Linux ARM64 Podman container with `--network none` and no
host mounts or host PID sharing. Run inside that container only.

```sh
SBE_TEST_CORE_DIR=/qa SBE_ISOLATED_PROCESS_TEST=1 /qa/changes.test -test.v -test.timeout 210s
```

The process test uses the panel's process backend and a test history store.
The isolated network can produce a missing-default-interface log line.
The tests do not cover systemd, procd, TUN, firewall state or real upstream
reachability. See the [compatibility audit](../architecture/sing-box-compatibility-audit.md)
for the original observations and release-specific differences.

See also [configuration dependencies and connection traces](dependency-review-and-tracing.md) for tag renames and launch evidence.
