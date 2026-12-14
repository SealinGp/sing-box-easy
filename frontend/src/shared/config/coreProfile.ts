import { computed, ref, shallowRef } from 'vue'
import type { CoreInfo, CompatibilityRule } from './coreInfo'
import { getCoreInfo } from './readCoreInfo'

export function reviewProfile(info?: CoreInfo, version?: string) {
  const report = info?.compatibility
  const candidate = info?.candidates?.find((build) => build.version === version)
  const current = (rule: CompatibilityRule) =>
    rule.installed !== 'clear' || (!!info?.running?.version && rule.running !== 'clear')
  const affected = report?.rules.filter((rule) => rule.locations?.length) ?? []
  const findings = affected.filter(current)
  const changes = candidate
    ? affected.filter((rule) => rule.targets?.[candidate.version] !== 'clear')
    : []
  return {
    candidate,
    findings,
    changes,
    comparison: affected.filter((rule) => current(rule) || changes.includes(rule)),
    blockers: candidate
      ? changes.filter((rule) => rule.targets?.[candidate.version] === 'blocker')
      : [],
    reviewed:
      !!report?.revision &&
      !!candidate &&
      changes.every((rule) => {
        const impact = rule.targets?.[candidate.version]
        return impact && impact !== 'unknown'
      }),
  }
}

export function matchMigration(rules: CompatibilityRule[], message: string) {
  const lower = message.toLowerCase()
  const match = rules.find((rule) => rule.marker && lower.includes(rule.marker.toLowerCase()))
  return (
    match?.id ?? (/deprecat|migration|will be removed/.test(lower) ? 'unclassified' : undefined)
  )
}

export function createCoreProfile(load = getCoreInfo) {
  const info = shallowRef<CoreInfo>()
  const failed = ref(false)
  const loading = ref(false)
  const loaded = ref(false)
  let generation = 0
  let inflight: Promise<CoreInfo | undefined> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let evidence = false

  // An older request must never restore a replaced binary or a logged-out session.
  function refresh() {
    clearTimeout(timer)
    const request = ++generation
    loading.value = true
    inflight = load(evidence)
      .then(({ data }) => {
        if (request !== generation) return
        info.value = data
        failed.value = false
        return data
      })
      .catch(() => {
        // Retain existing form options and drafts, but never report a stale upgrade check.
        if (request === generation) failed.value = true
        return undefined
      })
      .finally(() => {
        if (request === generation) {
          loading.value = false
          loaded.value = true
          inflight = undefined
        }
      })
    return inflight
  }

  function ensure() {
    return inflight ?? (loaded.value ? Promise.resolve(info.value) : refresh())
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(refresh, 250)
  }

  function reset() {
    generation++
    clearTimeout(timer)
    inflight = undefined
    info.value = undefined
    evidence = false
    failed.value = loading.value = loaded.value = false
  }

  function review(active: boolean) {
    evidence = active
    if (active) void refresh()
  }

  const findings = computed(() => reviewProfile(info.value).findings)
  return { info, failed, loading, loaded, findings, ensure, refresh, schedule, reset, review }
}

export const coreProfile = createCoreProfile()
