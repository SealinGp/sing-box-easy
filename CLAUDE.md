# sing-box-easy

Read [AGENTS.md](AGENTS.md) for repository rules and [onboarding](doc/ONBOARDING.md)
for first-run setup and a complete settings request. The current handler directory
is `app/routes/apiv1/`. See the [implementation notes](doc/architecture/claude-reference.md)
for the original design rationale, compatibility cases and protocol details.

## Build and run

Use Go 1.25.3 and Bun (CI uses 1.3.10). Use Bun exclusively in `frontend/`.
Keep `bun.lock` and use `bun install --frozen-lockfile` for a reproducible checkout.
Never commit local YAML, credentials, generated databases or build output.

- From the root, use `scripts/dev-local.sh up` for both services. It needs `bin/app.yml` and the ignored `frontend/dev.sh`. See [first local run](doc/ONBOARDING.md#first-local-run).
- Open http://localhost:5179. Vite proxies `/api` to port 5100. Check `scripts/dev-local.sh status` and `curl -fsS http://localhost:5100/health`.
- Use `scripts/dev-local.sh logs backend` or `scripts/dev-local.sh logs frontend` for logs, `scripts/dev-local.sh restart backend` after Go edits and `scripts/dev-local.sh down` to stop.
- Build the panel with `go build -o bin/sing-box-easy ./main.go`. Hertz prefers the root `dist/` built by Vite. Release packaging embeds the UI through `app/webui/`.

## Architecture

The Go panel manages a separate sing-box process. `main.go` reads YAML and calls
`app.Run` in `app/svr.go`. [Bootstrap](app/bootstrap/modules.go) wires services
to a shared SQLite engine, starts workers and stops them before database closure.

- Keep HTTP decoding, authentication and response mapping in `app/routes/apiv1/`. Put business logic in the owning service in `app/pkg/`. Respect [backend layer tests](app/architecture/).
- Register routes once in [routes.go](app/routes/apiv1/routes.go) on the public, authenticated or admin group. Clients use `/api/v1`. The router mirrors `/api/1.12.12` for compatibility.
- SQLite uses XORM and modernc.org/sqlite. Keep models in the owning package. Append ordered migrations in [migrations.go](app/pkg/database/migrations.go).
- [Vue entry](frontend/src/main.ts) installs Pinia, Vue Router and app plugins. Compose features in `frontend/src/app/`. Each `features/<name>/` owns its pages, clients and stores. Keep imports inside the feature or shared layers. Only the owner imports its `internal/` modules.
- See the [frontend module map](doc/architecture/frontend-modules-plan.md) and [backend module map](doc/architecture/backend-modules-plan.md) for ownership.

## Response envelope reference

Use `respOK`, `respErr` and `respondOperationError`. Business errors normally return
HTTP 200 with `{code, data, msg}`. [Axios](frontend/src/shared/runtime/http.ts)
throws `ApiError` for nonzero codes. SSE carries one envelope per event. Use
[stream.ts](frontend/src/shared/runtime/stream.ts) so Bearer tokens stay in headers.

## Configuration safety

- Route config changes through the appropriate service and [config.Manager](app/pkg/singbox/config/document.go). Preserve unknown JSON fields. Use `UpdateConfigSection` for raw section edits, `UpdateOutboundsConfig` for outbound edits and `config.Service.Save` for whole documents.
- Keep the mutation lock, reference checks, same-directory staging, installed core validation, history snapshot and atomic rename. Keep `sections` and `outbounds` independent. Use the [DNS decoder](app/pkg/singbox/config/sections/dns_validation.go) for registry-backed options.
- The Go module pins sing-box 1.12.12. Gate version-sensitive controls on the installed core. Regenerate inventories with `go generate ./app/pkg/singbox/config/` and curate fields in `frontend/src/schemas/`.
- Keep runtime queries in `app/pkg/singbox/clashapi/`. For OpenWrt lifecycle changes, review [network restoration](app/pkg/platform/openwrtnet/) and [installation notes](openwrt_install.md).

## Subscription outbound tags

Preserve the full `<name> <fingerprint> | <subID>` identity and legacy matching.
Use [nodetag](app/pkg/singbox/config/outbounds/nodetag/) when importing nodes.
Review [tag migration](doc/architecture/claude-reference.md#subscription-outbound-tags)
and [probe settings](doc/architecture/claude-reference.md#subscription-probe-settings)
before changing refresh, reconciliation or persistence.

## Code style and testing

- Keep each non-test code file within 500 physical lines. Extract cohesive modules. Use `gofmt`, short lowercase packages and adjacent `*_test.go` tests.
- Use Vue 3.5, TypeScript 5.9, PascalCase components and typed `useX.ts` composables. Reuse shared controls, Tailwind 4 tokens and localized labels. Follow [interaction guidelines](frontend/INTERACTION_GUIDELINES.md). Preserve pane drafts through selector creation and cancellation.
- Run `go vet ./...` and `go test ./...` from the root. Add focused tests for behavior changes.
- In `frontend/`, add adjacent `*.test.ts` tests. Run `bun run check:architecture`, `bun run format:check`, `bun test`, `bun run build` and `bun run build:demo`. Use `bun run preview` for production UI checks.
- Exercise changed flows in a browser. For shared styles or bundling, follow the production preview checklist in AGENTS.md. Review the diff, file lengths and `git diff --check`.
- Use Conventional Commits. Include test results, UI screenshots and relevant migration or deployment effects in PRs. Treat install, update and release changes as deployment-sensitive.
