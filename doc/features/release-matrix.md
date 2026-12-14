# sing-box release checks

The panel and Linux fixtures share [one inventory](../../app/pkg/compatibility/releases.json).
Each entry pins a source commit and SHA-256 hashes from the official release assets.
Only reviewed stable builds with an identified local executable qualify for edits.
The local executable hash binds a preview to the installed binary. It does not certify its origin.

## Repeat the checks

Use Go, Python 3.9+, curl and a Linux Podman host or VM on amd64 or arm64.
Run from the project root.

```sh
python3 -B -m unittest discover -s scripts/compat
python3 scripts/compat/matrix.py --full --output /tmp/sbe-results
python3 scripts/compat/upstream.py --output /tmp/sbe-upstream
```

Use `--suite process` for stable checks, `--suite advisory` for prereleases,
or `--suite systemd` and `--suite procd` for separate service tests.
An optional `--cache` directory keeps downloads and each use rechecks their hashes.
The harness imports the OpenWrt root filesystem and builds a Debian image.
Test containers have private PID namespaces, no host binds and only loopback networking.
The manager fixtures use dedicated units and synthetic configuration. They do not test
vendor UCI packages, real TUN devices, firewall rules or the host network.

Pull requests run boundary versions. Nightly and release jobs run every reviewed stable
patch. The process suite checks decoder behavior, local DNS, rule loading and refresh,
subscription reconciliation, activation, failed startup and recovery. Both managers
exercise the newest reviewed stable version through start, save, restart, restore and stop.
The advisory job checks capabilities and downloads independently and cannot block publication.
Logs and inventory snapshots are uploaded as workflow artifacts.

## Review a release

1. Read the scheduled upstream report. It compares tag commits, the normalized JSON
   schema, deprecation sources and rule action code. A moved pin fails the report.
   New tags produce annotations and diffs, with no write access or binary execution.
   To replay a pair locally, add `--repo /path/to/sing-box --base v1.14.1 --target v1.14.7`.
2. Inspect the upstream migration guide, decoder and runtime code even if the diff is empty.
   Add reviewed capabilities and official archive hashes for each architecture. Include
   musl builds for the latest stable version. Mark both sides of behavior changes as boundaries.
3. Update the catalog, migration instructions and fixtures for any new behavior.
   Run the full matrix before merging. Keep prereleases advisory.

## Local verification on 2026-12-14

Linux arm64 containers ran the following fixtures on synthetic documents.

| Builds | Operations | Result |
| --- | --- | --- |
| 1.14.0 through 1.14.9 | Capability checks, mixed DNS startup rejection, migrations, renames, subscription reconciliation, local DNS and downloads, activation and recovery | Passed on all ten patches |
| 1.14.9 | Debian bookworm systemd and OpenWrt 24.10.4 procd lifecycle | Passed on both managers |
| 1.15.0-beta.1 | Capability checks and downloads | Passed, advisory only |

The local source comparison from 1.14.1 to 1.14.7 detected changes in all four
tracked files. The upstream tag inventory had no unreviewed releases when checked.
These results cover the local arm64 run. Hosted CI and amd64 need their own results.
