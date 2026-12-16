# sing-box-easy

> `CLAUDE.md` holds the same rules for Claude agents; change both files together.

See [onboarding](doc/ONBOARDING.md) for first-run setup and a complete settings
request. The current handler directory is `app/routes/apiv1/`. See the
[implementation notes](doc/architecture/claude-reference.md) for the original
design rationale, compatibility cases and protocol details.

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
- Exercise changed flows in a browser. For shared styles or bundling, follow the [production preview checklist](#production-preview-checklist) below. Review the diff, file lengths and `git diff --check`.
- Use Conventional Commits. Include test results, UI screenshots and relevant migration or deployment effects in PRs. Treat install, update and release changes as deployment-sensitive.

## Project layout

The Go entry point is `main.go`; server setup, bootstrap and routes live in
`app/`, services in `app/pkg/` and API handlers in `app/routes/apiv1/`. Frontend
source is in `frontend/src/`: composition in `app/`, capability-owned pages,
clients and stores in `features/`, reusable controls, configuration models and
transport in `shared/`, generated inventories in `schemas/` and locales in
`i18n/`. Static assets are in `frontend/src/assets/` and `frontend/public/`.
API and migration docs are in `doc/`; install and update scripts are in
`scripts/`; runtime examples are `app.yml.example` and `init_state.json.example`.

Use Bun, never `npm`, `npx`, `yarn` or `pnpm`, in `frontend/`. Run
`bun run format` to apply the Prettier configuration and `bun run preview` to
preview the production build.

## Detailed frontend rules

### Frontend styling and readability (required)

- Use Tailwind utilities for layout, spacing, typography, color, borders,
  responsive states and ordinary interactions. Do not add handwritten CSS or
  inline styles that duplicate available utilities. Prefer existing semantic
  tokens such as `bg-bg-secondary`, `text-text-primary` and `border-border` over
  repeated literal colors; use the shared spacing and radius scales where possible.
- Reuse shared components and interaction composables before creating another
  implementation. Keep genuinely shared selectors in the existing style modules;
  use Tailwind `@apply` for their utility-based declarations. Do not move all
  component styles into a new stylesheet merely to avoid utility classes.
- Custom CSS is appropriate for theme tokens, keyframes, third-party integration
  and behavior utilities cannot express clearly. Runtime measurements, chart
  coordinates and user-controlled dimensions may use bound styles or CSS custom
  properties. Keep these exceptions narrow and explain non-obvious constraints.
- Keep theme registration in `frontend/src/style.css` and its imported token
  definitions. Use `@reference` only for independently compiled styles that need
  access to utilities; do not redundantly reference the theme from files already
  imported by the main stylesheet. Verify default and dark theme variables in
  the production build after changing style imports.
- Follow `frontend/.prettierrc.json` and `frontend/.prettierignore`. Write readable,
  expanded templates and control flow: separate attributes, statements and
  logical sections instead of packing a component or handler onto one line.
  Do not compress formatting to satisfy the 500-line limit. Extract substantial
  template event logic into named functions; avoid multi-statement inline handlers.
- Keep Vue templates focused on rendering. Extract cohesive state and lifecycle
  logic into typed composables and reusable UI into components with explicit
  props and emits. Preserve state ownership, draft lifetime, DOM refs and cleanup
  behavior when splitting a component.
- Keep Tailwind class names statically discoverable. Use complete literal class
  alternatives rather than constructing utility names from string fragments.
  Keep dynamic values in CSS variables where appropriate.
- For Vite chunk rules, match dependency package boundaries inside `node_modules`;
  never classify application `.vue` files by a broad substring such as `vue`.
  Check production navigation and lazy-loaded pages after changing bundling.

### File size and reusable design (required)

- No project code file may exceed **500 physical lines**, including comments
  and blank lines. For Vue single-file components, count the entire file
  (template, script, and styles together). Test files are exempt, including
  `*_test.go`, `*.test.*`, and `*.spec.*`.
- Keep every new or modified non-test code file within this limit. When working
  on an existing oversized file, split it into cohesive modules as part of the
  change. Do not hide excess code by compressing formatting or moving production
  logic into test files. Unrelated legacy files can be addressed in separate
  work; their existence does not waive the rule for files being changed.
- Group related functions by responsibility and extract reusable components,
  composables, services, utilities, or Go packages whenever practical. Reuse
  existing abstractions before introducing another implementation of the same
  behavior. Keep public interfaces small and dependencies explicit.
- Split at meaningful responsibility boundaries, not arbitrary line numbers.
  Avoid speculative abstractions or tiny wrappers that only add indirection.
  Preserve behavior and run the relevant checks after extraction.
- Before finishing a code change, check the line counts of all added or modified
  non-test code files and resolve any file exceeding 500 lines.

### Reveal dependent fields only when relevant (required)

- Hide dependent fields until their controlling option is enabled. For example,
  show Update Interval only when Auto-update is selected; proximity and reveal
  should communicate the relationship without an explanatory paragraph.
- Preserve draft values when toggled off and back on. Validate dependent fields
  only while relevant, and keep hidden values from activating disabled behavior.
- Keep the revealed fields near their controller, preserve keyboard order, and
  avoid moving focus automatically. Respect reduced-motion preferences.

### Concise guidance and on-demand help (required)

- Prefer clear labels and short, valid examples over explanatory paragraphs.
  For example: `1h, 24h, 7d, 2w (weeks)`.
- When a field needs further explanation, place an information icon beside its
  label and reveal the explanation only on request. Support hover, keyboard
  focus, and touch; allow dismissal with Escape or an outside interaction.
- Keep validation errors next to the field. Do not hide errors or essential
  consequences behind a tooltip. Reuse shared field-help components.

### Familiar icons and shared mental models (required)

- Prefer icons for actions and view controls when their meaning is readily
  recognizable. Add visible text when an icon alone cannot identify the action
  accurately; do not make users guess an unfamiliar symbol.
- Choose icons grounded in users' everyday objects and established conventions:
  a recognizable wastebasket for deletion, rows for a list, and tiles for cards.
  Like the macOS Trash, the visual should resemble the familiar real-world
  object where applicable. Build understanding and trust through existing human
  knowledge rather than requiring users to learn arbitrary symbols.
- Reuse the project's icon family and consistent meanings. Every icon-only
  control must have a localized accessible name and tooltip, a visible focus
  state, and a comfortable click/touch target. Expose selected/toggled states
  programmatically as well as visually.

For frontend interaction work, follow `frontend/INTERACTION_GUIDELINES.md`.
When a workflow requires a missing entity, provide creation at its selector and
preserve the originating draft through creation, cancellation, and return.

Keep stores and clients with their features, for example
`features/routing/store.ts` and `features/subscriptions/client.ts`. Prefer
TypeScript interfaces and typed service wrappers for API calls.

## Detailed testing rules

Add focused Go tests for config mutation, subscriptions, node rules, routes and
storage behavior when changing those areas. Add focused frontend behavior tests
when changing state or data handling. Review the diff for unintended behavior
changes, especially after extraction or bulk formatting, and fix review
findings before delivery.

### Production preview checklist

Manually exercise affected flows in the browser. Shared styling or bundling
changes also require production-preview checks: light and dark themes, narrow
and wide layouts, keyboard focus, reduced motion, loading/empty/error states and
layout overflow. For tables, verify sticky headers, scrolling and row actions;
for animation, verify interruption and reduced motion. Report what was actually
verified and any remaining limitations; a successful build alone is not UI QA.

## Commits, pull requests and security

Recent history uses Conventional Commits such as `feat:`, `fix:`, `docs:` and
`style:` with concise imperative subjects, for example
`fix: parse Shadowsocks URI query parameters`. Pull requests should include a
summary, test and build results, linked issues when applicable, screenshots for
UI changes, and config, migration or install-script impacts.

Do not commit real credentials, generated local databases or machine-specific
`app.yml` changes; use `app.yml.example` for documented defaults. Treat
`scripts/` and release packaging changes as deployment-sensitive and test them
in a disposable environment when possible.
