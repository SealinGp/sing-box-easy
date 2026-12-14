import type { CompatibilityRule } from '../../shared/config/coreInfo'

export const categories = ['all', 'blockers', 'guided'] as const
export type Category = (typeof categories)[number]

export function findingGroups(
  rules: CompatibilityRule[],
  target: string,
  hasRunning: boolean,
  downloads: boolean,
) {
  return {
    all: rules,
    blockers: rules.filter(
      (rule) =>
        rule.installed === 'blocker' ||
        (hasRunning && rule.running === 'blocker') ||
        rule.targets?.[target] === 'blocker',
    ),
    guided: rules.filter((rule) => rule.guided || (downloads && rule.id === 'download_detour')),
  }
}
