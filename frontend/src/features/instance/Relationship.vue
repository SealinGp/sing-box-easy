<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronDownIcon,
  ArrowLongRightIcon,
  GlobeAltIcon,
  ServerStackIcon,
  ArrowsRightLeftIcon,
} from '@heroicons/vue/24/outline'
import { useInstance, type Path } from './store'
import { hopLink, observed, pathLabel, type Sample } from './paths'
import { activation } from '../../shared/config/activation'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import Guide from './Guide.vue'
import IdentitySettings from './IdentitySettings.vue'

const props = defineProps<{ samples: Sample[]; running?: boolean }>()
const device = useInstance()
const { t } = useI18n()
const open = ref(false)
const guide = ref(false)
const active = useWorkspaceActive()
const selected = ref(0)
const status = computed(() => activation.current.value?.state)
const paths = computed(() => device.graph?.paths ?? [])
const path = computed(() => paths.value[selected.value] ?? paths.value[0])
const last = computed(() => path.value?.steps.at(-1))
const next = computed(() => {
  const n = last.value
  if (n?.type === 'direct') return 'Internet'
  if (n?.target) return n.target
  if (n?.kind === 'endpoint')
    return n.count && n.count > 1 ? t('machine.multiple', { n: n.count }) : t('machine.dynamic')
  return t('machine.unknown')
})
const seen = (p: Path) => props.running && observed(p, props.samples)
const summary = computed(() => device.info?.summary)
const mode = computed(() =>
  props.running === false || status.value === 'stopped'
    ? 'stopped'
    : status.value === 'pending'
      ? 'pending'
      : 'config',
)
watch([open, active, () => activation.current.value?.saved], async () => {
  if (open.value && active.value) {
    await device.load(true)
    selected.value = Math.max(0, paths.value.findIndex(seen))
  }
})
</script>
<template>
  <section class="mb-3 min-w-0 rounded-xl border border-border bg-bg-secondary text-text-primary">
    <button
      type="button"
      class="flex w-full min-w-0 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm focus-visible:outline-primary"
      :aria-expanded="open"
      @click="open = !open"
    >
      <ArrowsRightLeftIcon class="size-4 shrink-0 text-primary" />
      <span class="shrink-0 text-xs font-medium text-text-secondary">
        {{ t('machine.' + mode) }}
      </span>
      <span class="min-w-0 flex-1 truncate font-medium">
        {{ summary ? pathLabel(summary) : t('machine.local') }}
      </span>
      <span class="hidden text-xs text-text-secondary sm:inline">{{ t('machine.learn') }}</span>
      <ChevronDownIcon
        class="size-4 shrink-0 motion-safe:transition-transform"
        :class="{ 'rotate-180': open }"
      />
    </button>
    <div
      v-show="open"
      class="space-y-3 border-t border-border p-3"
    >
      <div class="flex flex-wrap gap-1">
        <button
          v-for="tab in [false, true]"
          :key="String(tab)"
          class="rounded-lg px-3 py-2 text-sm font-medium text-text-secondary aria-pressed:bg-primary aria-pressed:text-white"
          :aria-pressed="guide === tab"
          @click="guide = tab"
        >
          {{ t(tab ? 'machine.learn' : 'machine.local') }}
        </button>
      </div>
      <Guide v-if="guide" />
      <div
        v-show="!guide"
        class="min-w-0 space-y-3"
      >
        <div
          v-if="device.error"
          role="alert"
          class="text-sm text-danger"
        >
          {{ device.error }}
          <button
            class="underline"
            @click="device.load(true)"
          >
            {{ t('ep.retry') }}
          </button>
        </div>
        <p
          v-else-if="!device.graph"
          class="text-sm"
        >
          {{ t('common.loading') }}
        </p>
        <template v-else-if="path">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <select
              v-model="selected"
              class="min-w-0 max-w-full truncate rounded-lg border border-border bg-bg-primary px-2 py-2"
              :aria-label="t('machine.paths')"
            >
              <option
                v-for="(p, i) in paths"
                :key="i"
                :value="i"
              >
                {{ i + 1 }} · {{ p.steps.map((n) => n.tag || n.type).join(' → ') }}
              </option>
            </select>
            <span
              v-if="seen(path)"
              class="text-emerald-700 dark:text-emerald-400"
            >
              ● {{ t('machine.seen') }}
            </span>
            <span
              v-else
              class="text-text-secondary"
            >
              {{ t(path.conditional ? 'machine.possible' : 'machine.config') }}
            </span>
            <span v-if="device.graph.truncated">{{ t('machine.truncated') }}</span>
          </div>
          <div class="flex items-center justify-center gap-2 text-xs text-text-secondary">
            <strong>sing-box-easy</strong>
            <span class="w-8 border-t border-dashed border-current"></span>
            {{ t('machine.controls') }} ↓
          </div>
          <div class="rounded-xl border border-border bg-bg-primary p-3">
            <header class="mb-2 flex items-center justify-center gap-2 text-sm font-medium">
              <ServerStackIcon class="size-4 text-primary" />
              sing-box ·
              <span class="truncate">{{ device.name }}</span>
            </header>
            <div
              class="flex flex-col items-center justify-start gap-1 md:flex-row md:overflow-x-auto md:pb-1"
            >
              <template
                v-for="(n, i) in path.steps"
                :key="i"
              >
                <ArrowLongRightIcon
                  v-if="i"
                  class="size-5 shrink-0 text-primary max-md:rotate-90"
                />
                <RouterLink
                  v-if="i === 1"
                  :to="
                    path.rule < 0
                      ? '/dashboard/route/final-policy'
                      : { path: '/dashboard/route/rules', query: { focus: String(path.rule + 1) } }
                  "
                  class="shrink-0 rounded-lg border border-dashed border-border px-3 py-2 text-xs hover:border-primary"
                >
                  {{ t('nav.route') }} · {{ path.rule < 0 ? 'final' : '#' + (path.rule + 1) }}
                </RouterLink>
                <ArrowLongRightIcon
                  v-if="i === 1"
                  class="size-5 shrink-0 text-primary max-md:rotate-90"
                />
                <RouterLink
                  :to="hopLink(n)"
                  class="flex w-full min-w-0 flex-1 flex-col items-center rounded-lg border border-primary/20 bg-primary/5 px-2 py-2 text-center hover:border-primary md:min-w-28"
                >
                  <span class="text-xs text-text-secondary">
                    {{ t('machine.' + n.kind) }} · {{ n.type }}{{ n.port ? ' :' + n.port : '' }}
                  </span>
                  <strong
                    class="max-w-full truncate text-sm text-primary"
                    :title="n.tag"
                  >
                    {{ n.tag || n.type }}
                  </strong>
                </RouterLink>
              </template>
              <ArrowLongRightIcon class="size-5 shrink-0 text-primary max-md:rotate-90" />
              <div class="flex min-w-24 flex-col items-center gap-1 text-center text-xs">
                <GlobeAltIcon class="size-4" />
                {{ t('machine.next') }}
                <span class="wrap-anywhere font-medium">{{ next }}</span>
              </div>
            </div>
          </div>
        </template>
        <p
          v-else
          class="text-sm text-text-secondary"
        >
          {{ t(device.graph.unavailable ? 'machine.failed' : 'machine.noPath') }}
        </p>
        <IdentitySettings />
      </div>
    </div>
  </section>
</template>
