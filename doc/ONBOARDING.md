# Getting started with sing-box-easy

Operators use this panel to edit sing-box configuration, refresh subscriptions and
inspect live connections. A Go server hosts the Vue app and controls a separate
sing-box process. Start by identifying which state your change affects.

| State | Example | Owner |
| --- | --- | --- |
| Panel data in SQLite | Subscriptions, settings, config history | [Database startup](../app/pkg/database/xorm.go) and each feature’s XORM store |
| Active JSON on disk | DNS servers, routes, outbounds | [Config manager](../app/pkg/singbox/config/document.go) |
| Running core | Selected proxy, live connections | [Controller](../app/pkg/singbox/service.go) and [Clash API client](../app/pkg/singbox/clashapi/) |

[Go dependencies](../go.mod) include Hertz 0.10 and XORM 1.3. The
[frontend](../frontend/package.json) uses Vue 3.5, TypeScript 5.9, Pinia 3,
Tailwind 4 and Vite 7. Ordinary requests use JSON. Live views use server-sent events.

## First local run

Use Go 1.25.3, Bun 1.3.10 (the CI versions), Bash and `lsof`. An installed
`sing-box` is needed for config validation. Use a trusted development network.
The backend listens on all interfaces and an empty database seeds a default admin.

Run from the repository root. The [launcher](../scripts/dev-local.sh) calls
`bash ./dev.sh` in both directories. The frontend wrapper and local YAML are
ignored by Git. This setup preserves both files if present. Check existing paths
first so the panel uses a development database and config.

```bash
(cd frontend && bun install --frozen-lockfile)
mkdir -p bin
if [ ! -f frontend/dev.sh ]; then
  printf '%s\n' 'bun run dev' > frontend/dev.sh
fi
if [ ! -f bin/app.yml ]; then
  cat > bin/app.yml <<'YAML'
server:
  port: "5100"
  auth: "enabled"
sing_box:
  config_path: "bin/config.json"
  database_path: "bin/sing-box-easy.db"
  binary_path: "sing-box"
YAML
fi
scripts/dev-local.sh up
```

Once Go finishes compiling, run
`scripts/dev-local.sh status` and `curl -fsS http://localhost:5100/health`.
Open [the UI](http://localhost:5179). Vite proxies `/api` to port 5100 by default.
For a fresh database, follow the [first-login instructions](../README.md) and
change the default password immediately. Run `scripts/dev-local.sh restart backend`
after Go changes and `scripts/dev-local.sh down` to stop both services.

## Follow one save

1. [Settings.vue](../frontend/src/app/settings/Settings.vue) sends the number of config snapshots to keep through the [settings client](../frontend/src/features/settings/client.ts). [Axios](../frontend/src/shared/runtime/http.ts) adds the session token.
2. Hertz matches `PUT /api/v1/settings` in [routes.go](../app/routes/apiv1/routes.go). After authentication, the [handler](../app/routes/apiv1/settings_handler.go) binds `UpdateSettingsCommand`.
3. The [service](../app/pkg/settings/service.go) validates the entire request, including the 1–100 limit. [SetMany](../app/pkg/settings/batch.go) commits one SQLite transaction. Only then does the service update live retention.
4. The handler returns `{code, data, msg}`. Saving 20 then submitting 101 leaves 20 in SQLite. Both responses use HTTP 200, but the second carries code 4. Axios throws `ApiError` and the pane keeps the draft.

Try `go test ./app/pkg/settings -run TestUpdateSettingsValidatesWholeFormBeforeWriting`
to see why a rejected form must leave both stored and live values unchanged.

## Where to make a change

| Task | Start here |
| --- | --- |
| Wire a Go service | [main.go](../main.go) → [app.Run](../app/svr.go) → [bootstrap.Modules](../app/bootstrap/modules.go) → [Hertz](../app/routes/nodes.go) |
| Add a screen | [Vue entry](../frontend/src/main.ts) → [router](../frontend/src/app/router/index.ts) → [feature](../frontend/src/features/). Compose features in `frontend/src/app/`. Keep shared controls and transport in [shared/](../frontend/src/shared/). |
| Add a form field | [Generator](../cmd/gen-option-schema/) → [schemas and field curation](../frontend/src/schemas/) → [controls](../frontend/src/shared/config/forms/). The Go module pins sing-box 1.12.12. Check compatibility with the installed core. |
| Change storage | Add feature models beside their store. Append ordered upgrades to [migrations.go](../app/pkg/database/migrations.go). Startup runs pending migrations. |
| Check a build | [GitHub Actions](../.github/workflows/) runs CI on PRs and pushes to main. Separate workflows publish the demo and tagged releases. |

## Before a pull request

Run `go vet ./...` and `go test ./...` for Go. Build with
`go build -o bin/sing-box-easy ./main.go`. In `frontend/`, run
`bun run check:architecture`, `bun run format:check`, `bun test`, `bun run build`
and `bun run build:demo`. Exercise changed flows in a browser.

Use `gofmt` for Go and Prettier for Vue. Keep `*_test.go` and `*.test.ts` beside
the code they cover. Use Conventional Commits. Recent PRs used `feat/...` branches and merge
commits. See [CLAUDE.md](../CLAUDE.md) for coding conventions and
[AGENTS.md](../AGENTS.md) for the review checklist.
