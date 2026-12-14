export default {
  filters: { all: 'All', blockers: 'Potential blockers', guided: 'Guided fixes' },
  moreLocations: 'Show more · {count} remaining',
  located: 'Selected field',
  changedField: 'The saved version or field changed. Review the finding again.',
  draftKept: 'Your draft is open. Check the field before editing.',
  title: 'Compatibility',
  intro: 'Compare the saved configuration with your core and a release preview.',
  refresh: 'Check again',
  review: 'Review migration',
  summary: 'No findings | {count} finding | {count} findings',
  preview: '{version} · Findings {count} · Potential blockers {blockers}',
  untested: 'No reviewed preview for this target. Check the exact build before switching.',
  missing: 'Could not read the saved configuration. Open the JSON editor to inspect it.',
  failed: 'The compatibility check failed. Retry before relying on any previous results.',
  unavailable: 'This server does not provide compatibility checks.',
  installed: 'Installed',
  running: 'Running',
  target: 'Preview version',
  unknown: 'Unknown',
  unverified: 'This build has no reviewed release profile.',
  drift:
    'The running process reports another version. A restart may change how this file is interpreted.',
  offline:
    'Offline comparison using {platform} fixtures. The target binary has not been run on this host.',
  source: {
    executable: 'Configured binary',
    adapter: 'Core adapter',
    clash: 'Clash API',
    unavailable: 'No version reported',
    fixtures: 'Release fixtures',
  },
  details: 'Build details',
  binary: 'Binary SHA-256',
  schema: 'Schema SHA-256',
  tags: 'Build tags',
  references: 'Tag references',
  operations: 'Observed operations',
  revision: 'Saved revision',
  snapshot: 'The running process may use an earlier revision.',
  catalog: 'Catalog {version}',
  issues: 'Configuration findings',
  empty: 'No matching issues in the reviewed rules.',
  impact: {
    warning: 'Warning',
    blocker: 'Potential blocker',
    review: 'Review',
    clear: 'No known issue',
    unknown: 'Unknown',
  },
  since: 'Change in {version}',
  removal: 'Removal in {version}',
  paths: 'No locations | {count} location | {count} locations',
  search: 'Filter by tag or JSON path',
  noMatch: 'No matching locations.',
  docs: 'Upstream documentation',
  guide: 'Migration guide',
  events: 'No log events | {count} log event | {count} log events',
  logs: 'View logs',
  logSummary: 'Recent core logs · {lines} lines from {source}',
  noLogs: 'Core logs are unavailable. The configuration check is independent of logs.',
  historical: 'Log evidence only',
  historyHint: 'These events do not establish a current issue or confirm a successful migration.',
  unclassified: 'Unclassified migration warning',
  producer: 'Reporting version',
  expired: 'This warning is outside the current log window.',
  rule: {
    download_detour: {
      title: 'Remote rule-set downloads',
      why: 'The legacy download_detour warns on 1.14. Default startup failed on 1.15.0-beta.1, even when the configuration check passed.',
      action:
        'Choose a shared named http_clients entry or an inline http_client. For plain direct access, use engine “go” without detour. Preserve any custom routing. Replace download_detour in the same edit.',
      verify:
        'The first named client becomes the default unless route.default_http_client is set. Check other downloads, then test startup both with and without cached rule sets.',
    },
    client_conflict: {
      title: 'Conflicting download settings',
      action:
        'Keep one explicit http_client and remove download_detour in the same edit. Check the intended outbound and test an uncached download.',
    },
    empty_direct: {
      title: 'HTTP client detour to a plain direct outbound',
      action:
        'For ordinary direct downloads, remove the detour and set engine to “go”. Review other consumers before editing a shared client. Test a fresh download.',
    },
    implicit_client: {
      title: 'Implicit download client',
      action:
        'Specify a named or inline HTTP client. An empty object still falls back to the default. Check the default outbound and other consumers before adding a shared client.',
      verify:
        'Test a fresh download and a restart. The implicit fallback failed at default startup on 1.15.0-beta.1.',
    },
    tun_stack: {
      title: 'Explicit TUN stack',
      action:
        'Check the target build tags and the new default stack before removing stack. Compare TCP, UDP and DNS routing on the intended host.',
    },
    dns_address: {
      title: 'Legacy DNS address filters',
      action:
        'Evaluate the intended server, match its response and respond explicitly. Verify rule order, empty answers and fallback with representative A and AAAA queries.',
    },
    dns_empty: {
      title: 'Empty DNS rule-set matches',
      action:
        'Inspect the IP ranges in referenced rule sets. Make the empty-answer policy explicit in response rules and test fallback.',
    },
    dns_strategy: {
      title: 'DNS action strategy',
      action:
        'Express address-family selection in rule conditions. Test A and AAAA answers and internal domain lookups before removing the old strategy.',
    },
    mixed_dns: {
      title: 'Mixed DNS matching modes',
      action:
        'Review query_type and ip_version alongside legacy fields across all rules. Inspect referenced rule sets and compare internal lookups, answers and fallbacks in order.',
    },
    independent_cache: {
      title: 'Independent DNS cache',
      action:
        'Review cache isolation between resolvers and remove independent_cache when the new behavior is suitable. Compare cold and cached answers.',
    },
    store_rdrc: {
      title: 'Persistent DNS cache',
      action:
        'Choose a retention policy first. Replacing store_rdrc with store_dns persists more DNS data. Check privacy and disk usage before enabling it.',
    },
    legacy_server: {
      title: 'Legacy DNS server format',
      action:
        'Convert each address to the corresponding typed server. Keep the tag and verify transport, bootstrap DNS and dependent rules.',
    },
    missing_outbound: {
      title: 'Routing rule points to a missing outbound',
      action:
        'Choose an existing outbound or endpoint. Earlier checks can pass even when startup fails. From 1.14.5 the core also rejects this during validation.',
    },
    direct_action: {
      title: 'Direct route action',
      action:
        'Use the route action with a named direct outbound. Check the resulting connection path. This change concerns the rule action only.',
    },
    numeric_delay: {
      title: 'Numeric fallback delay',
      action:
        'Convert nanoseconds to a duration such as 300ms when targeting 1.14.5 or later. Versions 1.14.5 and 1.14.6 reject numeric delays.',
    },
    duration_delay: {
      title: 'Duration fallback delay',
      action:
        'For 1.14.0 through 1.14.4, use nanoseconds. For example, 300ms is 300000000. Verify both address families.',
    },
  },
}
