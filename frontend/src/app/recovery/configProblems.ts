/**
 * The frontend half of the config pre-check. The panel refuses a change that
 * would break a reference and describes each problem in the error body. This
 * module reads that body and says where each problem is fixed.
 *
 * Two backends report here: reference_check.go (`outbound_reference`) and the
 * dependency package (`dependency_review`).
 */

const DESTINATIONS = {
  'route.final': '/dashboard/route/final-policy',
  'route.rules': '/dashboard/route/rules',
  'route.rule_set': '/dashboard/route/rule-sets',
  'dns.servers': '/dashboard/dns/servers',
  'dns.rules': '/dashboard/dns/rules',
  'dns.settings': '/dashboard/dns/settings',
  inbounds: '/dashboard/inbounds',
  outbounds: '/dashboard/outbounds/list',
  node_rules: '/dashboard/outbounds/node-rules',
  traffic_policies: '/dashboard/route/policies',
  config: '/dashboard/config',
} as const

/** The page that edits a family of settings. `config` is the JSON editor. */
export type ProblemField = keyof typeof DESTINATIONS
export const PROBLEM_FIELDS = Object.keys(DESTINATIONS) as ProblemField[]

const REFERENCE_KINDS = ['missing_outbound', 'empty_group'] as const
const REVIEW_KINDS = [
  'missing',
  'duplicate',
  'empty_group',
  'default_not_member',
  'dns_order',
  'cycle',
  'implicit_default',
  'unrecognized',
  'managed',
] as const
export type ProblemKind = (typeof REFERENCE_KINDS)[number] | (typeof REVIEW_KINDS)[number]

const TARGET_TYPES = ['inbound', 'outbound', 'dns', 'rule_set'] as const
export type TargetType = (typeof TARGET_TYPES)[number] | 'other'

export interface ConfigProblem {
  kind: ProblemKind
  field: ProblemField
  /** Exact config path: "route.final", "route.rules[3]". */
  where: string
  tag: string
  target: TargetType
  /** The node rule or traffic policy that manages the tag. */
  owner?: string
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const isDict = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isField = (value: string): value is ProblemField =>
  Object.prototype.hasOwnProperty.call(DESTINATIONS, value)

function fieldForPath(kind: string, where: string): ProblemField {
  // The forms do not show a field they do not know.
  if (kind === 'unrecognized') return 'config'
  const path = where.replace(/\[\d+\]/g, '')
  if (path === 'dns.final' || path.startsWith('route.default_domain_resolver'))
    return 'dns.settings'
  const match = PROBLEM_FIELDS.find((field) => path === field || path.startsWith(field + '.'))
  return match ?? 'config'
}

function readReference(entry: Record<string, unknown>): ConfigProblem | undefined {
  const [kind, field, tag] = [text(entry.kind), text(entry.field), text(entry.tag)]
  if (!(REFERENCE_KINDS as readonly string[]).includes(kind) || !isField(field) || !tag) return
  return {
    kind: kind as ProblemKind,
    field,
    where: text(entry.where) || field,
    tag,
    target: 'outbound',
  }
}

function readReview(entry: Record<string, unknown>): ConfigProblem | undefined {
  const [kind, where] = [text(entry.kind), text(entry.where)]
  if (!(REVIEW_KINDS as readonly string[]).includes(kind) || !where) return
  const target = isDict(entry.target) ? entry.target : {}
  const type = text(target.kind)
  return {
    kind: kind as ProblemKind,
    field: fieldForPath(kind, where),
    where,
    tag: text(target.tag),
    target: (TARGET_TYPES as readonly string[]).includes(type) ? (type as TargetType) : 'other',
    owner: text(entry.owner) || undefined,
  }
}

/**
 * Extracts the problems from an error response's `data`, or returns [] when
 * the body is anything else.
 *
 * Strict on purpose. This decides whether a dialog interrupts the operator, and
 * an entry it cannot understand would produce a row that says nothing. Such
 * entries are dropped; if none survive, the caller shows the error's message.
 */
export function parseConfigProblems(data: unknown): ConfigProblem[] {
  if (!isDict(data) || !Array.isArray(data.problems)) return []
  const read =
    data.reason === 'outbound_reference'
      ? readReference
      : data.reason === 'dependency_review'
        ? readReview
        : undefined
  if (!read) return []
  return data.problems
    .filter(isDict)
    .map(read)
    .filter((problem): problem is ConfigProblem => !!problem)
}

/** Locale key of a field. vue-i18n reads a dot in a key as a nested path. */
export const messageKey = (field: ProblemField): string => field.replace('.', '_')

export function destinationFor(field: ProblemField): string {
  return DESTINATIONS[field]
}

export interface ProblemGroup {
  field: ProblemField
  to: string
  problems: ConfigProblem[]
}

/**
 * Groups problems by the page that fixes them, `route.final` first: it stops
 * the service whatever traffic arrives, and one picker fixes it.
 */
export function groupProblems(problems: readonly ConfigProblem[]): ProblemGroup[] {
  return PROBLEM_FIELDS.map((field) => ({
    field,
    to: DESTINATIONS[field],
    problems: problems.filter((problem) => problem.field === field),
  })).filter((group) => group.problems.length > 0)
}
