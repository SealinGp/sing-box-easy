export interface Answer {
  name: string
  type: string
  data: string
  ttl: number
}
export interface Reply {
  result?: { status: number; answers: Answer[] }
  error?: string
}
export interface VerificationRow {
  type: string
  core: Reply
  lan?: Reply
}

export function ruleExamples(rules: readonly unknown[]) {
  const domains = new Set<string>()
  const tags = new Set<string>()
  function collect(entries: readonly unknown[]) {
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue
      const rule = entry as Record<string, unknown>
      for (const key of ['domain', 'domain_suffix', 'rule_set']) {
        const value = rule[key]
        for (const item of Array.isArray(value) ? value : [value]) {
          if (typeof item !== 'string' || !item) continue
          if (key === 'rule_set') tags.add(item)
          else domains.add(item.replace(/^\./, ''))
        }
      }
      if (Array.isArray(rule.rules)) collect(rule.rules)
    }
  }
  collect(rules)
  return { domains: [...domains], tags: [...tags] }
}

// A TTL countdown or a rotated address order doesn't indicate different answers.
export function answersDiffer(row: VerificationRow) {
  const core = row.core.result
  const lan = row.lan?.result
  if (!core || !lan) return false
  const values = (answers: Answer[]) =>
    answers.map((a) => JSON.stringify([a.name.toLowerCase(), a.type, a.data.trim()])).sort()
  return (
    core.status !== lan.status ||
    JSON.stringify(values(core.answers)) !== JSON.stringify(values(lan.answers))
  )
}
