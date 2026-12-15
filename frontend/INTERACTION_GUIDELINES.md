# Frontend interaction guidelines

## Design interactions from first principles

Start with the user’s goal, the object they are acting on, the information they
need, and their likely next action. Choose controls and layout from those needs
rather than copying a familiar component or exposing the implementation model.

- Put actions on the objects they affect and show the result where the action
  was triggered. Keep validation, request errors, loading, and completion
  feedback beside the submitting control or inside its active panel. A toast
  must not be the only feedback for an operation inside a panel.
- Prefer direct, reversible manipulation. For example, remove an overview card
  with × on the card; turn its vacant slot into an Add card entry point listing
  only cards not already included. Preserve the draft until Save or Cancel.
- Reduce navigation, memory burden, and unnecessary confirmations. Preserve
  spatial context, keyboard focus, and layout while showing progress or errors.
- Validate the complete flow: discovery, action, visible result, failure, retry,
  cancellation, and recovery, including keyboard and narrow-screen use.

## Create missing dependencies where they are selected

When operation A depends on an entity B, the selector for B must provide a path
to create B. A user should not need to abandon their current work or discover a
separate management page to satisfy the dependency.

- Place a clearly named action such as **Create DNS group** beside the selector,
  including when search returns no results or there are no available entities.
- Anticipate the next step after an unsuccessful search: searchable dependency
  dropdowns must offer **Create …** as the final action below the options. Keep
  it visible with matches, without matches, and when the list is empty. Present
  it as an action, not a selectable data value.
- Support search filtering by meaningful names (and relevant identifiers).
  Carry the search text into the creation form as an editable suggested name;
  never create an entity just because a search produced no results.
- Dismiss the dropdown before opening the creation popover, anchored to the
  persistent selector. Keep the action keyboard-accessible and restore focus
  on cancellation. Successful creation selects the new item without losing A.
- Prefer a contextual inline editor or anchored panel. A link to the management
  page is appropriate for a complex workflow, provided it preserves the draft
  and offers a clear return to the originating operation.
- Preserve all of A's values, validation state and editing position. Creating B
  must not submit, clear, or silently save A.
- After successful creation, refresh B's choices, select the newly created
  entity, return to A and focus its selector. Do not require a manual refresh.
- Cancelling creation returns to A with its previous selection and draft intact.
- Keep errors beside the relevant fields; retain entered values so users can
  correct them. Prevent duplicate submissions during persistence.
- If permission prevents creation, explain why and offer the available access
  or management path. Do not expose a nonfunctional create button.
- If the user opens the management page rather than quick creation, provide a
  return path and preserve the originating draft there too.
- Honor reduced motion and keyboard focus. Loading feedback must preserve layout.

Example: **Add Traffic Policy → Resolve DNS with → Create DNS group → Save →
return to the traffic policy with the new group selected**. Cancelling must keep
the original conditions, outbound and DNS choice.

Review this round trip on desktop and mobile, including an empty selector,
validation failure, cancellation, successful creation, and keyboard navigation.
Lab prototypes must identify sample data and must not call persistence APIs.

## Make configuration changes inspectable

Configuration editors should offer both a plain-language outcome and a technical
view at the point of editing. Let users switch between them without leaving the
form or losing their draft.

- Update the technical preview from the same draft used for submission; do not
  maintain a separate illustrative JSON example that can drift from the form.
- Show concrete additions and, when supported, changes/removals with before/after
  values. Identify affected sections, ordering, generated references, fallback
  behavior, and reuse decisions. Provide copyable output.
- Distinguish proposed, validated, and applied changes. A generated fragment is
  not a complete config or proof that existing rules will permit the outcome.
  State when live-config merge, ordering, or core validation has not occurred.
- Hide invalid or stale generated output and explain what needs correction.
- Preserve the submitted configuration snapshot with the result when useful for
  review. Avoid exposing unrelated credentials or private configuration fields.
- Keep the technical view optional, accessible by keyboard, and usable on narrow
  screens. Trust comes from accurate, inspectable behavior rather than assurances.

## Size form fields for their content

- Base columns on the available panel width, not the browser viewport. A wide
  page can still contain a narrow popover or nested editor.
- Group related settings. Keep ports, priorities, durations, and tolerances
  compact; give names and selectors moderate width and URLs, paths, lists,
  and structured editors full rows when needed.
- Keep toggle/interval pairs together. Allow descriptions to wrap independently
  of the input width, without squeezing the input or its adjacent label.
- Use shared Input fieldSize hints and schema field layouts before adding local
  width overrides. Keep existing values, validation, and keyboard order intact.
- Check desktop and phone panel widths. Long labels, selected options, matcher
  values, and helper text must not force horizontal scrolling. Vertical scrolling
  remains appropriate for long forms; keep submit controls reachable.

- Prefer short, valid examples for familiar input formats instead of explaining
  their syntax in prose (for example, `1h, 24h, 7d, 2w (weeks)`). Keep important
  behavioral consequences visible; report constraints beside the field when
  validation fails. Do not repeat information already clear from its label.

- Put additional field explanations behind an information icon beside the label.
  Reveal help on hover, keyboard focus, or tap, and support Escape/outside
  dismissal. Keep errors and essential consequences visible. Shared Input hints
  use this pattern by default; use inline hints only for brief examples that
  need to remain visible.

## Reveal dependent fields when their option is enabled

Show fields only when their controlling choice makes them relevant. For example,
Auto-update reveals Update Interval beside it. Preserve its draft value when
disabled and re-enabled; skip irrelevant validation and do not let hidden values
activate disabled behavior. Keep the controller and dependent fields together,
with natural keyboard order and no automatic focus jump.

## Present records as compact lists or detail cards

- Use the shared table collection's icon switch for list and card views. List
  cells present a single primary value on one line; full details belong in the
  card view or an accessible overflow tooltip, rather than stacked table rows.
- Preserve sorting, filtering, row identity and selection when changing views.
  Allow column resizing with pointer and keyboard, and remember widths per table.
- Support selecting records individually and all visible records, with a mixed
  checkbox state for partial selection. Show the selection count and available
  bulk actions beside the collection. Keep existing business selection and bulk
  actions connected in both views; never add a second independent selection.
- Bulk actions must identify their targets and show loading, failures and partial
  results where submitted. Destructive business operations must retain their
  existing permission, dependency and confirmation checks.

## Review the complete task with Nielsen's ten usability heuristics

Use these [usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
as questions during design review and as observable outcomes in browser tests.
Start with a task a user wants to finish, then walk the successful path and
interrupt it at the point where the user could lose work or misunderstand risk.

| Check | What to verify |
| --- | --- |
| 1. Is system status visible? | Show progress, the save result and the current service state where the action started. Keep pending restarts accessible across workspaces. |
| 2. Does the interface speak the user's language? | Name the affected rule set, destination, resolver and actual scope before exposing JSON. |
| 3. Can the user leave and return? | Restore the draft, search, scroll and focus after visiting a dependency. Confirm before discarding changed input. |
| 4. Are actions consistent? | Use the same labels, icons, disabled states and confirmation semantics across cards, lists, the overview and detail pages. |
| 5. Can we prevent a mistake? | Check dependencies, file classification and revisions at preview and commit. Show disruptive consequences before the user confirms. |
| 6. Can the user recognize the answer? | Display current values, references and alternatives beside each choice. Make exceptions to a policy visible. |
| 7. Can frequent users move quickly? | Support keyboard navigation, direct links to verified objects and retry of individual failed items. |
| 8. Does the first screen show the decision? | Put the changed scope and essential consequences first. Keep long lists and technical detail available on demand. |
| 9. Can the user recover? | Keep input and prior observations, mark stale results, identify the failed step and explain how to continue. |
| 10. Is useful help available here? | Show concise field help on request. Link version warnings to the affected field, guidance and verification step. |

### Evidence for configuration changes

- A policy revision includes management state. A candidate hash binds a preview
  to its command. The core file fingerprint identifies the saved file. Compare
  values within the same category only.
- A successful save can change management data alone. Report its effect separately
  from any earlier pending restart. Before restarting, explain that the core
  loads **all** saved changes and that connections can be interrupted.
- An observed startup matching the saved file still leaves traffic to verify.
  Show connection time, launch time, evidence source and missing observations.
  A comparison with an old connection cannot establish a DNS leak.
- In a rule-set handoff, distinguish inheriting a resolver from adding no DNS
  match. Preserve prior DNS scope for an exception. Show conditional precedence,
  terminal actions and uncertainty before asking users to accept the fallback.
- When a write loses its response, verify the predicted resulting revision
  before reporting success. A retry of the check must issue only reads.
  A failed node probe after a subscription sync does not justify another sync.
- Keep credentials and connection details out of query strings, persisted tab
  state, screenshots and diagnostic exports. End pending jobs on session exit.

### Acceptance walkthrough

Run against isolated local data with `scripts/dev-local.sh` and repeat in the
production preview. Record the viewport, language, theme, motion preference,
observed network writes and any simulated responses in the delivery notes.

1. Add a domain set to a policy with a dedicated resolver. Select fallback only
   for the new set. Inspect both scopes, return to edit, then save. Repeat from
   a filtered rule-set card after choosing to configure later.
2. Change the underlying configuration between preview and save. Review the
   affected sections, keep independent edits, re-evaluate DNS and verify that
   the original command cannot overwrite another user's work.
3. Inspect a connection established before the current launch. Fail one active
   check, retry just that check and follow a log link back to the sample.
4. Interrupt a subscription batch with a provider download failure, a restart
   failure and an ambiguous network outcome. Count writes per provider. Check
   the same operation from both the overview and subscriptions page.
5. With keyboard only, open a long editor, switch between form and technical
   views, fix a validation error, interrupt a transition and return to the
   trigger. Check light and dark themes at desktop and phone widths.
