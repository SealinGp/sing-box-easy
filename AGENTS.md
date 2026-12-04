# Repository Guidelines

## Project Structure & Module Organization

This repository contains a Go backend and a Vue 3 frontend for managing sing-box configuration. Backend entrypoint code is in `main.go`; server setup and routes live under `app/`, with reusable packages in `app/pkg/` and API handlers in `app/routes/v1_12_12/`. Frontend source is in `frontend/src/`, organized by application composition in `app/`, capability-owned pages, clients and stores in `features/`, and reusable controls, configuration models and transport in `shared/`. Generated inventories remain in `schemas/` and locales in `i18n/`. Static frontend assets are in `frontend/src/assets/` and `frontend/public/`. API and migration docs are in `doc/`; install/update scripts are in `scripts/`; runtime examples include `app.yml.example` and `init_state.json.example`.

## Build, Test, and Development Commands

Use `scripts/dev-local.sh` from the repository root to manage local development
services. Run `scripts/dev-local.sh up` for development and interactive UI
checks. Open `http://localhost:5179`; Vite proxies API requests to the backend
on port 5100. Use `status` to check both services, `logs backend` or
`logs frontend` to follow logs, `restart backend` after Go changes, and
`down` to stop the stack.

- `go test ./...`: run all Go unit and integration tests.
- `go build -o bin/sing-box-easy ./main.go`: build the backend binary.
- `cd frontend && bun install`: install frontend dependencies.
- `cd frontend && bun run build`: type-check with `vue-tsc` and build the frontend bundle.
- `cd frontend && bun run preview`: preview the production frontend build.
- `cd frontend && bun test`: run frontend tests.
- `cd frontend && bun run format:check`: check source and Vite configuration formatting.
- `cd frontend && bun run format`: apply the repository's Prettier configuration.

The frontend uses **bun**, not npm — `bun.lock` is the lockfile and there is no
`package-lock.json`. Do not run `npm`/`npx`/`yarn`/`pnpm` here.

## Coding Style & Naming Conventions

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
- Follow `frontend/.prettierrc.json` and `.prettierignore`. Write readable,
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

Format Go code with `gofmt`; keep package names short, lowercase, and domain-focused. Go tests should use `_test.go` files beside the code they exercise. Vue components use PascalCase filenames such as `NodeList.vue`; composables use `useX.ts`; keep stores and clients with their features, for example `features/routing/store.ts` and `features/subscriptions/client.ts`. Prefer TypeScript interfaces and typed service wrappers for API calls.

## Testing Guidelines

The backend uses Go's standard `testing` package. Add focused tests for config mutation, subscriptions, node rules, routes, and storage behavior when changing those areas. Run `go test ./...` before submitting backend changes.

For frontend changes, run `bun test`, `bun run format:check` and `bun run build`
from `frontend/`. Add focused behavior tests when changing state or data handling.
Review the diff for unintended behavior changes, especially after extraction or
bulk formatting, and fix review findings before delivery. Check physical line
counts of changed non-test code files and run `git diff --check`.

Manually exercise affected flows in the browser. Shared styling or bundling
changes also require production-preview checks: light and dark themes, narrow
and wide layouts, keyboard focus, reduced motion, loading/empty/error states and
layout overflow. For tables, verify sticky headers, scrolling and row actions;
for animation, verify interruption and reduced motion. Report what was actually
verified and any remaining limitations; a successful build alone is not UI QA.

## Commit & Pull Request Guidelines

Recent history follows Conventional Commits, especially `feat:`, `fix:`, `docs:`, and `style:`. Use concise imperative subjects, for example `fix: parse Shadowsocks URI query parameters`. Pull requests should include a summary, test/build results, linked issues when applicable, screenshots for UI changes, and notes about config, migration, or install-script impacts.

## Security & Configuration Tips

Do not commit real credentials, generated local databases, or machine-specific `app.yml` changes. Use `app.yml.example` for documented defaults. Treat `scripts/` and release packaging changes as deployment-sensitive; test them in a disposable environment when possible.
