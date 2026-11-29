<script setup lang="ts">
import { reactive, computed, watch } from 'vue'
import { canonical } from '../../utils/managedPolicyDraft'
import type { ManagedCommand, ManagedPolicy, ManagedSnapshot } from '../../services/trafficPolicy'
import Button from '../Button.vue'
const props = defineProps<{ policy: ManagedPolicy; snapshot: ManagedSnapshot; busy: boolean }>()
const emit = defineEmits<{ preview: [command: ManagedCommand] }>()
const selection = reactive({ dns: { start: -1, count: 0 }, route: { start: -1, count: 0 } })
const parts = computed(() =>
  (['dns', 'route'] as const).flatMap((key) => {
    const saved = props.policy[key === 'dns' ? 'dns_members' : 'route_members'] ?? []
    const all = props.snapshot[key === 'dns' ? 'dns_rules' : 'route_rules']
    if (
      !saved.length ||
      all.filter((_, i) => canonical(all.slice(i, i + saved.length)) === canonical(saved))
        .length === 1
    )
      return []
    return [{ key, all, saved }]
  }),
)
watch(
  parts,
  (items) => {
    for (const part of items) {
      const first = part.saved[0]!
      const candidates = part.all.flatMap((r, i) =>
        (
          part.key === 'dns'
            ? first.tag && r.tag === first.tag
            : r.action === first.action && r.outbound === first.outbound
        )
          ? [i]
          : [],
      )
      const start = candidates.length === 1 ? candidates[0]! : -1
      const slice = part.all.slice(start, start + part.saved.length)
      const sameMembers =
        slice.length === part.saved.length &&
        slice.every((r, i) => {
          const member = part.saved[i]!
          return (
            r.tag === member.tag &&
            r.match_response === member.match_response &&
            r.action === member.action
          )
        })
      let count = 0
      if (start >= 0 && (part.key === 'route' || sameMembers)) count = part.saved.length
      selection[part.key] = { start, count }
    }
  },
  { immediate: true },
)
function changes(part: (typeof parts.value)[number]) {
  const { start, count } = selection[part.key]
  const current = part.all.slice(start, start + count)
  const lines: string[] = []
  for (let i = 0; i < Math.max(current.length, part.saved.length); i++) {
    const from = current[i] ?? {},
      to = part.saved[i] ?? {}
    for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
      if (canonical(from[k]) === canonical(to[k])) continue
      if (Array.isArray(from[k]) && Array.isArray(to[k])) {
        const a = from[k] as unknown[],
          b = to[k] as unknown[]
        const diff = [
          ...a.filter((v) => !b.includes(v)).map((v) => '− ' + v),
          ...b.filter((v) => !a.includes(v)).map((v) => '+ ' + v),
        ]
        if (diff.length) {
          lines.push('#' + (start + i + 1) + ' ' + k + ' · ' + diff.join(', '))
          continue
        }
      }
      lines.push(
        '#' +
          (start + i + 1) +
          ' ' +
          k +
          ' · ' +
          JSON.stringify(from[k] ?? null) +
          ' → ' +
          JSON.stringify(to[k] ?? null),
      )
    }
  }
  return lines
}
function preview() {
  const cmd: ManagedCommand = { action: 'repair_policy', id: props.policy.id }
  for (const part of parts.value)
    cmd[part.key === 'dns' ? 'dns_selection' : 'route_selection'] = { ...selection[part.key] }
  emit('preview', cmd)
}
</script>
<template>
  <div class="space-y-3">
    <section
      v-for="part in parts"
      :key="part.key"
      class="space-y-1 text-sm"
    >
      <label>
        {{ $t('managed.replaceRange') }} · {{ part.key }}
        <select
          v-model="selection[part.key].start"
          class="block w-full bg-bg-secondary"
        >
          <option
            :value="-1"
            disabled
          >
            {{ $t('managed.chooseRule') }}
          </option>
          <option
            v-for="(rule, i) in part.all"
            :key="i"
            :value="i"
          >
            #{{ i + 1 }} · {{ JSON.stringify(rule) }}
          </option>
          <option :value="part.all.length">{{ $t('managed.afterAllRules') }}</option>
        </select>
      </label>
      <label>
        {{ $t('managed.replaceCount') }}
        <input
          v-model.number="selection[part.key].count"
          type="number"
          min="0"
          :max="part.all.length - selection[part.key].start"
          class="w-16 bg-bg-secondary"
        />
      </label>
      <ul
        v-if="selection[part.key].start >= 0"
        class="space-y-1 break-words text-xs"
      >
        <li
          v-for="line in changes(part)"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
      <details v-if="selection[part.key].start >= 0">
        <summary>{{ $t('managed.diffTitle') }}</summary>
        <pre class="max-h-40 overflow-auto"
          >{{ $t('managed.before') }}
{{
            JSON.stringify(
              part.all.slice(
                selection[part.key].start,
                selection[part.key].start + selection[part.key].count,
              ),
              null,
              2,
            )
          }}
{{ $t('managed.after') }}
{{ JSON.stringify(part.saved, null, 2) }}</pre
        >
      </details>
    </section>
    <Button
      v-if="parts.length"
      :disabled="busy || parts.some((part) => selection[part.key].start < 0)"
      @click="preview"
    >
      {{ $t('managed.restore') }}
    </Button>
  </div>
</template>
