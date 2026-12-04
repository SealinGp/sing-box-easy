<script setup lang="ts">
import { session } from '../app/session'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDeployment } from '../app/useDeployment'
import { routeService } from '../features/routing/client'
import type { RouteRule } from '../shared/config/routeConfig'
import {
  routeConditionGroups,
  routeRuleOutcome,
} from '../shared/config/rules/routeRulePresentation'

const { t } = useI18n()
const rules = ref<RouteRule[]>([])
const { authEnabled } = useDeployment()
const canRead = computed(() => !authEnabled.value || Boolean(session.getToken()))
const loaded = ref(false)
const loading = ref(false)
const error = ref('')
const selected = ref<number>()
const hovered = ref<number>()
const selectedTarget = ref('')
const active = computed(() => selected.value ?? hovered.value)
async function load() {
  if (loading.value || (authEnabled.value && !session.getToken())) return
  loading.value = true
  error.value = ''
  try {
    const response = await routeService.getRouteRules()
    if (response.code || !Array.isArray(response.data?.rules)) throw new Error(response.msg)
    rules.value = response.data.rules
    loaded.value = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法读取路由规则'
  } finally {
    loading.value = false
  }
}
function onToggle(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open && !loaded.value) void load()
}

function label(rule: RouteRule) {
  if (rule.type === 'logical') return '组合条件 (' + rule.mode + ')'
  const key = (rule.domain && 'domain') || routeConditionGroups(rule).flat()[0]
  if (!key) return '所有流量'
  const values = [rule[key]].flat()
  return key + ' · ' + values[0] + (values.length > 1 ? ' +' + (values.length - 1) : '')
}
const rows = computed(() =>
  rules.value.map((rule, index) => ({
    index,
    rule,
    name: label(rule),
    target: routeRuleOutcome(rule, t),
    y: 20 + index * 34,
  })),
)
const targets = computed(() => {
  const keys = [...new Set(rows.value.map((row) => row.target))]
  return keys.map((name, i) => ({
    name,
    y: ((i + 0.5) * height.value) / keys.length,
    count: rows.value.filter((row) => row.target === name).length,
  }))
})
const height = computed(() => Math.max(56, rows.value.length * 34 + 6))
function lit(index: number, target: string) {
  if (selectedTarget.value) return selectedTarget.value === target
  return active.value === undefined || active.value === index
}
function clear() {
  hovered.value = undefined
  selected.value = undefined
  selectedTarget.value = ''
}
function pick(index: number) {
  const previous = selected.value
  clear()
  if (previous !== index) selected.value = index
}
function pickTarget(name: string) {
  const previous = selectedTarget.value
  clear()
  if (previous !== name) selectedTarget.value = name
}
</script>

<template>
  <details
    v-if="canRead"
    class="border-t border-border"
    @toggle="onToggle"
    @keydown.esc="clear"
  >
    <summary class="cursor-pointer px-5 py-3 text-sm">
      本地配置的路由规则
      <span v-if="rules.length">({{ rules.length }})</span>
    </summary>
    <div
      v-if="loading || error || !rows.length"
      class="p-5"
      role="status"
    >
      {{ loading ? '正在读取规则…' : error || '当前没有路由规则' }}
      <button
        v-if="error"
        class="ml-2 underline"
        @click="load"
      >
        重试
      </button>
    </div>
    <div
      v-else
      class="overflow-x-auto px-4 py-4"
    >
      <div class="min-w-[570px]">
        <div class="mb-2 grid grid-cols-[44%_27%_29%] text-xs text-text-secondary">
          <span>匹配规则</span>
          <span></span>
          <span>出站 / 处理动作</span>
        </div>
        <div
          class="relative"
          :style="{ height: height + 'px' }"
        >
          <svg
            class="pointer-events-none absolute inset-y-0 left-[44%] h-full w-[27%]"
            :viewBox="'0 0 100 ' + height"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              v-for="row in rows"
              :key="row.index"
              :d="
                'M0 ' +
                row.y +
                ' C45 ' +
                row.y +
                ',55 ' +
                targets.find((v) => v.name === row.target)?.y +
                ',100 ' +
                targets.find((v) => v.name === row.target)?.y
              "
              fill="none"
              stroke="currentColor"
              vector-effect="non-scaling-stroke"
              :class="lit(row.index, row.target) ? 'text-primary' : 'text-border'"
              :opacity="
                lit(row.index, row.target) && (active !== undefined || selectedTarget) ? 1 : 0.45
              "
            />
          </svg>
          <button
            v-for="row in rows"
            :key="row.index"
            :style="{ top: row.y + 'px' }"
            class="absolute left-0 flex h-8 w-[44%] -translate-y-1/2 items-center gap-2 rounded px-2 text-left text-sm hover:bg-bg-primary focus-visible:outline"
            :class="
              lit(row.index, row.target) ? 'text-text-primary' : 'text-text-secondary opacity-55'
            "
            :aria-pressed="selected === row.index"
            @pointerenter="hovered = row.index"
            @pointerleave="hovered = undefined"
            @focus="hovered = row.index"
            @blur="hovered = undefined"
            @click="pick(row.index)"
          >
            <span class="text-xs tabular-nums text-text-secondary">{{ row.index + 1 }}</span>
            <span class="truncate">{{ row.name }}</span>
          </button>
          <button
            v-for="target in targets"
            :key="target.name"
            :style="{ top: target.y + 'px' }"
            class="absolute left-[71%] max-w-[29%] -translate-y-1/2 rounded border border-border bg-bg-primary px-2 py-1 text-left text-sm focus-visible:outline"
            :class="
              selectedTarget === target.name || rows[active ?? -1]?.target === target.name
                ? 'border-primary text-primary'
                : ''
            "
            :aria-pressed="selectedTarget === target.name"
            @click="pickTarget(target.name)"
          >
            {{ target.name }}
            <span class="text-xs text-text-secondary">· {{ target.count }}</span>
          </button>
        </div>
      </div>
    </div>
    <aside
      v-if="selected !== undefined && rows[selected]"
      class="sticky bottom-0 max-h-52 overflow-auto border-t border-border bg-bg-secondary px-5 py-3"
    >
      <button
        class="float-right text-sm underline"
        @click="clear"
      >
        收起
      </button>
      <strong>规则 {{ selected + 1 }} → {{ rows[selected]?.target }}</strong>
      <pre class="mt-2 whitespace-pre-wrap break-all text-xs">{{
        JSON.stringify(rows[selected]?.rule, null, 2)
      }}</pre>
    </aside>
  </details>
</template>
