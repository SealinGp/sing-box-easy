// The DNS rule ladder diagram.
export default {
  title: 'DNS rule flow',
  desc: 'Rules run in order. Some matches continue to the next rule.',
  empty: 'No DNS rules are configured, so every query goes straight to dns.final.',
  query: 'Query',
  entersRules: 'enters the rule list',
  final: 'dns.final',
  servers: 'Servers',
  corroborated: 'Log agrees',
  predicted: 'predicted',
  runtimeOnly: 'needs runtime state: {fields}',
  loadFailed: 'Failed to load the DNS configuration',
  noConditions: '(no conditions)',
}
