<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Bars3Icon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import ConnectionDetailFold from '../../shared/ui/DetailFold.vue'
import Badge from '../Badge.vue'
import IconButton from '../IconButton.vue'
import type { ManagedPolicy } from '../../services/trafficPolicy'
import type { RoutingCondition } from '../../utils/routeRulePresentation'
import RoutingConditionNode from '../RoutingConditionNode.vue'
import './ruleList.css'

const props = defineProps<{
  index: number
  end?: number
  node: RoutingCondition
  labelPrefix: string
  result: string
  resultNote?: string
  owner?: ManagedPolicy
  handle?: Record<string, unknown>
}>()
const { t } = useI18n()
const router = useRouter()
const open = ref(false)
const mountedDetails = ref(false)
function toggleDetails() {
  open.value = !open.value
  if (open.value) mountedDetails.value = true
}
const detailId = useId()
const number = computed(() =>
  props.end && props.end > props.index + 1
    ? props.index + 1 + '–' + props.end
    : String(props.index + 1),
)
</script>
<template>
  <div class="rule-list-row">
    <div class="rule-columns">
      <button
        v-if="handle"
        v-bind="handle"
        class="list-drag-handle"
        :aria-label="t('route.rules.reorder.handle', { position: index + 1 })"
      >
        <Bars3Icon class="h-4 w-4" />
      </button>
      <span
        v-else
        class="rule-number"
      >
        {{ number }}
      </span>
      <button
        type="button"
        class="rule-disclosure"
        :aria-expanded="open"
        :aria-controls="detailId"
        @click="toggleDetails"
      >
        <span class="rule-match">
          <ChevronRightIcon
            class="rule-chevron"
            :class="{ 'rotate-90': open }"
          />
          <RoutingConditionNode
            :node="node"
            :label-prefix="labelPrefix"
            compact
            class="min-w-0 break-words"
          />
        </span>
        <span class="rule-result-flow flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          <span
            aria-hidden="true"
            class="text-primary"
          >
            →
          </span>
          <span class="break-all font-medium">{{ result }}</span>
          <span
            v-if="resultNote"
            class="text-text-secondary"
          >
            · {{ resultNote }}
          </span>
        </span>
        <span class="rule-source">
          <Badge
            :variant="owner ? 'primary' : 'secondary'"
            size="sm"
          >
            {{ t(owner ? 'lab.trafficPolicies' : 'managed.configRule') }}
          </Badge>
          <span
            v-if="owner"
            class="truncate text-xs text-text-secondary"
          >
            {{ owner.name }}
          </span>
        </span>
      </button>
      <div
        class="rule-actions"
        v-if="!handle"
      >
        <IconButton
          v-if="owner"
          action="edit"
          :label="t('managed.editPolicy') + ' · ' + owner.name"
          @click="router.push({ path: '/dashboard/route/policies', query: { policy: owner.id } })"
        />
        <slot
          v-else
          name="actions"
        />
      </div>
    </div>
    <ConnectionDetailFold
      v-if="mountedDetails"
      :id="detailId"
      :open="open"
      @collapsed="mountedDetails = false"
    >
      <div class="rule-expanded"><slot /></div>
    </ConnectionDetailFold>
    <slot name="status" />
  </div>
</template>
