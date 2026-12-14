<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDownIcon, ArrowTopRightOnSquareIcon } from '@heroicons/vue/24/outline'
import type {
  CompatibilityRule,
  Impact,
  LogEvidence as Evidence,
} from '../../shared/config/coreInfo'
import Card from '../../shared/ui/Card.vue'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import StatusIndicator from '../../shared/ui/StatusIndicator.vue'
import LogEvidence from './LogEvidence.vue'

const props = defineProps<{
  revision: string
  rule: CompatibilityRule
  target: string
  events: Evidence[]
  expanded: boolean
}>()
defineEmits<{ toggle: [] }>()
const { t, te } = useI18n()
const query = ref('')
const pageSize = 30
const limit = ref(pageSize)
watch([query, () => props.revision], () => {
  limit.value = pageSize
})
const locations = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return props.rule.locations ?? []
  return (
    props.rule.locations?.filter(({ path, tags }) =>
      [path, ...(tags ?? [])].some((name) => name.toLowerCase().includes(term)),
    ) ?? []
  )
})
const tones = {
  blocker: 'danger',
  warning: 'warning',
  review: 'info',
  clear: 'secondary',
  unknown: 'secondary',
} as const
const impacts = computed<{ label: string; impact: Impact }[]>(() => [
  { label: t('compatibility.installed'), impact: props.rule.installed },
  { label: t('compatibility.running'), impact: props.rule.running },
  { label: props.target, impact: props.rule.targets?.[props.target] ?? 'unknown' },
])
const key = computed(() => 'compatibility.rule.' + props.rule.id)
const steps = computed(() =>
  ['action', 'verify'].map((name) => key.value + '.' + name).filter((id) => te(id)),
)
const eventCount = computed(() => props.events.reduce((total, group) => total + group.count, 0))
</script>

<template>
  <Card
    padding="none"
    class="min-w-0 scroll-mt-4"
    :id="'finding-' + rule.id"
  >
    <h3>
      <button
        type="button"
        class="flex w-full items-center gap-3 rounded-surface p-4 text-left hover:bg-bg-tertiary focus-visible:ring-2 focus-visible:ring-primary"
        :aria-expanded="expanded"
        @click="$emit('toggle')"
      >
        <span class="flex flex-1 flex-wrap items-center justify-between gap-3">
          <span class="space-y-1">
            <span class="block text-base font-semibold text-text-primary">
              {{ te(key + '.title') ? t(key + '.title') : rule.id }}
            </span>
            <span class="block text-xs text-text-secondary">
              {{ t('compatibility.paths', { count: rule.locations?.length }) }}
              <template v-if="eventCount">
                · {{ t('compatibility.events', { count: eventCount }) }}
              </template>
            </span>
          </span>
          <span class="flex flex-wrap gap-x-5 gap-y-2">
            <span
              v-for="item in impacts"
              :key="item.label"
              class="flex flex-col gap-1"
            >
              <span class="text-xs text-text-secondary">{{ item.label }}</span>
              <StatusIndicator :variant="tones[item.impact]">
                {{ t('compatibility.impact.' + item.impact) }}
              </StatusIndicator>
            </span>
          </span>
        </span>
        <ChevronDownIcon
          class="size-4 shrink-0 text-text-secondary"
          :class="{ 'rotate-180': expanded }"
          aria-hidden="true"
        />
      </button>
    </h3>
    <div
      v-if="expanded"
      class="space-y-4 border-t border-border p-4 text-sm"
    >
      <div class="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div class="min-w-0 space-y-3 break-words text-text-secondary">
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
            <h4 class="text-sm font-semibold text-text-primary">{{ t('compatibility.guide') }}</h4>
            <span v-if="rule.since && rule.since !== rule.removal">
              {{ t('compatibility.since', { version: rule.since }) }}
            </span>
            <span v-if="rule.removal">
              {{ t('compatibility.removal', { version: rule.removal }) }}
            </span>
          </div>
          <p
            v-if="te(key + '.why')"
            class="text-text-primary"
          >
            {{ t(key + '.why') }}
          </p>
          <ol class="list-decimal space-y-2 pl-5 leading-relaxed">
            <li
              v-for="step in steps"
              :key="step"
            >
              {{ t(step) }}
            </li>
          </ol>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              :href="rule.docs"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex items-center gap-1 text-primary hover:underline"
            >
              {{ t('compatibility.docs') }}
              <ArrowTopRightOnSquareIcon
                class="size-4"
                aria-hidden="true"
              />
            </a>
            <RouterLink
              to="/dashboard/diagnostics"
              class="text-primary hover:underline"
            >
              {{ t('nav.diagnostics') }}
            </RouterLink>
          </div>
        </div>
        <div class="min-w-0 space-y-2">
          <Input
            v-if="(rule.locations?.length ?? 0) > 5"
            v-model="query"
            :placeholder="t('compatibility.search')"
            :aria-label="t('compatibility.search')"
          />
          <ul
            class="max-h-56 divide-y divide-border overflow-auto rounded-control border border-border bg-bg-secondary"
            :aria-label="t('compatibility.paths', { count: locations.length })"
          >
            <li
              v-for="location in locations.slice(0, limit)"
              :key="location.path"
              class="break-all px-3 py-2"
            >
              <span
                v-if="location.tags?.length"
                class="block font-medium text-text-primary"
              >
                {{ location.tags.join(', ') }}
              </span>
              <RouterLink
                :to="{ path: '/dashboard/config', query: { field: location.path, revision } }"
                class="flex min-h-9 items-center justify-between gap-2 rounded-control text-primary underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-primary"
              >
                <code class="text-xs">{{ location.path }}</code>
                <span class="shrink-0 text-xs">{{ t('downloads.editJson') }}</span>
              </RouterLink>
            </li>
            <li
              v-if="!locations.length"
              class="p-3 text-text-secondary"
            >
              {{ t('compatibility.noMatch') }}
            </li>
          </ul>
          <Button
            v-if="limit < locations.length"
            variant="secondary"
            size="sm"
            @click="limit += pageSize"
          >
            {{ t('compatibility.moreLocations', { count: locations.length - limit }) }}
          </Button>
        </div>
      </div>
      <slot />
      <LogEvidence
        v-if="events.length"
        :id="rule.id"
        :groups="events"
        class="border-t border-border pt-3"
      />
    </div>
  </Card>
</template>
