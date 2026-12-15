<script setup lang="ts">
import { useWorkspaceActive } from '../shared/ui/workspaceContext'
import { coreProfile } from '../shared/config/coreProfile'
import RuleSetPolicyLinks from '../features/traffic-policy/RuleSetPolicyLinks.vue'
import { ruleSetReferences } from '../features/traffic-policy/referenceIndex'
import { ref, watch, nextTick, shallowRef } from 'vue'
import RuleSetPolicyPrompt from '../features/traffic-policy/RuleSetPolicyPrompt.vue'
import RuleSets from '../features/routing/RuleSets.vue'
import { trafficPolicyService } from '../features/traffic-policy/client'
import type { RuleSet } from '../shared/config/routeConfig'

const active = useWorkspaceActive()
const links = shallowRef<ReturnType<typeof ruleSetReferences>>()
const loading = ref(false)
const selected = ref('')
const created = ref(false)
let trigger: HTMLElement | undefined
let returning = false
let paneTop = 0
let listTop = 0
let generation = 0
async function refresh() {
  const request = ++generation
  loading.value = true
  try {
    const current = await trafficPolicyService.list()
    if (request === generation) links.value = ruleSetReferences(current)
  } catch {
    if (request === generation) links.value = undefined
  } finally {
    if (request === generation) loading.value = false
  }
}
function configure(tag: string, event?: MouseEvent) {
  created.value = !event
  trigger = event?.currentTarget as HTMLElement | undefined
  paneTop = trigger?.closest('.workspace-pane')?.scrollTop ?? 0
  listTop = trigger?.closest('.scroll-region')?.scrollTop ?? 0
  selected.value = tag
}
function close() {
  selected.value = ''
  if (active.value) trigger?.focus({ preventScroll: true })
}
watch(
  [active, () => coreProfile.info.value?.compatibility?.revision],
  ([visible]) => {
    if (!visible) {
      returning = !!trigger
      return
    }
    void refresh()
  },
  { immediate: true },
)

async function restoreSource() {
  if (!active.value || !returning || !trigger) return
  await nextTick()
  const target = document.querySelector<HTMLElement>(
    '[data-configure-set="' + CSS.escape(trigger.dataset.configureSet ?? '') + '"]:not([inert] *)',
  )
  if (!target || !active.value) return
  returning = false
  const pane = target.closest('.workspace-pane')
  const list = target.closest('.scroll-region')
  if (pane) pane.scrollTop = paneTop
  if (list) list.scrollTop = listTop
  target.focus({ preventScroll: true })
}

async function rename(before: RuleSet, after: RuleSet) {
  const plan = await trafficPolicyService.plan({
    action: 'edit_and_rename_rule_set',
    rule_set_edit: { before, after },
  })
  await trafficPolicyService.commit(plan.command)
}
</script>

<template>
  <RuleSets
    :rename="rename"
    @created="configure"
    @ready="restoreSource"
  >
    <template #policy="{ tag }">
      <RuleSetPolicyLinks
        :tag="tag"
        :links="links?.get(tag)"
        :loading="loading"
        @configure="configure"
        @retry="refresh"
      />
    </template>
  </RuleSets>
  <RuleSetPolicyPrompt
    v-if="selected"
    :key="selected"
    :tag="selected"
    :created="created"
    @close="close"
  />
</template>
