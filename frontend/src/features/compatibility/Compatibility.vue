<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { ArrowPathIcon, ShieldCheckIcon } from '@heroicons/vue/24/outline'
import { coreProfile, reviewProfile } from '../../shared/config/coreProfile'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import Alert from '../../shared/ui/Alert.vue'
import Button from '../../shared/ui/Button.vue'
import Card from '../../shared/ui/Card.vue'
import Select from '../../shared/ui/volt/Select.vue'
import Skeleton from '../../shared/ui/Skeleton.vue'
import DownloadMigration from './DownloadMigration.vue'
import { categories, findingGroups, type Category } from './filters'
import MigrationAssistant from './MigrationAssistant.vue'
import BuildDetails from './BuildDetails.vue'
import CompatibilityFinding from './CompatibilityFinding.vue'
import LogEvidence from './LogEvidence.vue'

const route = useRoute()
const { t, te } = useI18n()
const active = useWorkspaceActive()
const { info, failed, loading } = coreProfile
const report = computed(() => info.value?.compatibility)
const installed = computed(() => info.value?.installed)
const running = computed(() => info.value?.running)
const versions = computed(
  () => info.value?.candidates?.map((build) => build.version).reverse() ?? [],
)
const selected = ref('')
const target = computed({
  get: () => selected.value || versions.value[0] || '',
  set: (version: string) => {
    selected.value = version
  },
})
const analysis = computed(() => reviewProfile(info.value, target.value))
const filter = ref<Category>('all')
const groups = computed(() =>
  findingGroups(
    analysis.value.comparison,
    target.value,
    !!running.value?.version,
    !!report.value?.download_clients,
  ),
)
const filtered = computed(() => groups.value[filter.value])
const targetLabel = computed(() => analysis.value.candidate?.version || t('compatibility.target'))
const known = computed(() =>
  versions.value.includes(installed.value?.version.replace(/^v/, '') ?? ''),
)
const logs = computed(() => report.value?.logs)
const historical = computed(() =>
  Object.entries(logs.value?.events ?? {}).filter(
    ([id]) => !analysis.value.comparison.some((rule) => rule.id === id),
  ),
)
const feature = computed(() => (typeof route.query.feature === 'string' ? route.query.feature : ''))
const selectedRule = computed(() =>
  analysis.value.comparison.find((rule) => rule.id === feature.value),
)
const firstPath = computed(() =>
  failed.value ? undefined : selectedRule.value?.locations?.[0]?.path,
)
const evidence = computed(() => {
  if (failed.value || !report.value?.revision || !analysis.value.reviewed) return 'unknown'
  if (firstPath.value) return 'active'
  if (!selectedRule.value && logs.value?.events[feature.value]?.length) return 'history'
  return 'unknown'
})
const expanded = ref(new Set<string>())
const root = ref<HTMLElement>()
const lifecycle = ref<InstanceType<typeof DownloadMigration>>()

watch([feature, target], () => {
  filter.value = 'all'
})
watch(filtered, (rows) => {
  if (!rows.length) filter.value = 'all'
  else if (!rows.some((rule) => expanded.value.has(rule.id))) expanded.value.add(rows[0]!.id)
})

function toggle(id: string) {
  if (expanded.value.has(id)) expanded.value.delete(id)
  else expanded.value.add(id)
}
function title(id: string) {
  const key = 'compatibility.rule.' + id + '.title'
  return te(key) ? t(key) : t('compatibility.unclassified')
}

watch(active, (enabled) => coreProfile.review(enabled), { immediate: true })
onBeforeUnmount(() => coreProfile.review(false))
watch(
  () => route.query.target,
  (value) => {
    selected.value = typeof value === 'string' ? value : ''
  },
  { immediate: true },
)
watch(
  [
    active,
    feature,
    () => analysis.value.comparison.map((rule) => rule.id).join(','),
    () => !!logs.value?.events[feature.value],
  ],
  async ([enabled, id]) => {
    if (!enabled) return
    const rules = analysis.value.comparison
    const current = new Set(rules.map((rule) => rule.id))
    for (const open of expanded.value) {
      if (!current.has(open)) expanded.value.delete(open)
    }
    if (current.has(id)) {
      if (!filtered.value.some((rule) => rule.id === id)) filter.value = 'all'
      expanded.value.add(id)
    } else if (rules[0] && !expanded.value.size) expanded.value.add(rules[0].id)
    if (!id) return
    await nextTick()
    const element = document.getElementById('finding-' + id)
    if (element && root.value?.contains(element)) element.scrollIntoView({ block: 'nearest' })
  },
  { immediate: true },
)
</script>
<template>
  <div
    ref="root"
    class="page-shell space-y-5 text-text-primary"
  >
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="flex items-center gap-2 text-2xl font-semibold">
          <ShieldCheckIcon
            aria-hidden="true"
            class="size-7 text-primary"
          />
          {{ t('compatibility.title') }}
        </h2>
        <p class="mt-1 text-sm text-text-secondary">{{ t('compatibility.intro') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-4">
        <RouterLink
          v-if="route.query.from === 'logs'"
          to="/dashboard/logs"
          class="text-sm text-primary underline"
        >
          {{ t('managed.editing.returnLogs') }}
        </RouterLink>
        <RouterLink
          to="/dashboard/config"
          class="text-sm font-medium text-primary hover:underline"
        >
          {{ t('config.title') }}
        </RouterLink>
        <Button
          variant="secondary"
          size="sm"
          :loading="loading"
          @click="coreProfile.refresh()"
        >
          <ArrowPathIcon
            aria-hidden="true"
            class="size-4"
          />
          {{ t('compatibility.refresh') }}
        </Button>
      </div>
    </header>
    <section
      v-if="feature && !loading"
      class="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border p-3 text-sm"
      role="status"
    >
      <div class="min-w-0 space-y-1 break-words">
        <p class="font-semibold">{{ title(feature) }} · {{ t('managed.editing.' + evidence) }}</p>
        <p>
          {{ t('compatibility.installed') }} · {{ installed?.version || '—' }} ·
          {{ t('compatibility.running') }} · {{ running?.version || '—' }}
        </p>
        <code v-if="firstPath">{{ firstPath }}</code>
      </div>
      <RouterLink
        v-if="firstPath && report?.revision"
        class="text-primary underline"
        :to="{ path: '/dashboard/config', query: { field: firstPath, revision: report.revision } }"
      >
        {{ t('managed.editing.review') }}
      </RouterLink>
    </section>
    <Alert
      v-if="failed"
      type="error"
    >
      {{ t('compatibility.failed') }}
    </Alert>
    <Skeleton
      v-else-if="loading && !info"
      class="h-40 w-full"
      :aria-label="t('common.loading')"
    />
    <Alert
      v-else-if="!report"
      type="warning"
    >
      {{ t('compatibility.unavailable') }}
    </Alert>
    <template v-if="report">
      <Card class="space-y-4">
        <div class="grid gap-4 sm:grid-cols-3">
          <div
            v-for="item in [
              { key: 'installed', build: installed },
              { key: 'running', build: running },
            ]"
            :key="item.key"
            class="min-w-0 space-y-1"
          >
            <h3 class="text-sm text-text-secondary">{{ t('compatibility.' + item.key) }}</h3>
            <p class="break-all font-mono text-xl font-semibold">
              {{ item.build?.version || t('compatibility.unknown') }}
            </p>
            <p class="text-xs text-text-secondary">
              {{ t('compatibility.source.' + (item.build?.source || 'unavailable')) }}
              <template v-if="item.build?.os">· {{ item.build.os }}/{{ item.build.arch }}</template>
            </p>
          </div>
          <div class="min-w-0 space-y-1">
            <label
              for="core-preview"
              class="block text-sm text-text-secondary"
            >
              {{ t('compatibility.target') }}
            </label>
            <Select
              v-model="target"
              input-id="core-preview"
              class="w-full"
              :options="versions"
            />
            <p class="text-xs text-text-secondary">
              {{
                analysis.candidate
                  ? t('compatibility.offline', {
                      platform: analysis.candidate.os + '/' + analysis.candidate.arch,
                    })
                  : t('compatibility.untested')
              }}
            </p>
          </div>
        </div>
        <Alert
          v-if="installed?.version && running?.version && installed.version !== running.version"
          type="warning"
        >
          {{ t('compatibility.drift') }}
        </Alert>
        <Alert
          v-if="!known"
          type="info"
        >
          {{ t('compatibility.unverified') }}
        </Alert>
        <div
          class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-text-secondary"
        >
          <p>
            {{ t('compatibility.revision') }} ·
            <code>{{ report.revision.slice(0, 12) || t('compatibility.unknown') }}</code>
            · {{ t('compatibility.snapshot') }}
          </p>
          <BuildDetails
            :installed="installed"
            :target="analysis.candidate"
            :revision="report.revision"
            :catalog="report.catalog"
          />
        </div>
      </Card>
      <DownloadMigration ref="lifecycle" />
      <Alert
        v-if="!report.revision"
        type="warning"
      >
        {{ t('compatibility.missing') }}
      </Alert>
      <section
        v-else
        class="space-y-3"
      >
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="text-lg font-semibold">{{ t('compatibility.issues') }}</h2>
          <p
            v-if="analysis.reviewed && !failed"
            aria-live="polite"
            class="text-sm font-medium"
            :class="analysis.blockers.length ? 'text-danger' : 'text-text-secondary'"
          >
            {{
              t('compatibility.preview', {
                version: target,
                count: analysis.changes.length,
                blockers: analysis.blockers.length,
              })
            }}
          </p>
        </div>
        <Card
          v-if="!analysis.comparison.length && !failed && analysis.reviewed"
          class="text-sm text-text-secondary"
        >
          {{ t('compatibility.empty') }}
        </Card>
        <div
          v-if="analysis.comparison.length > 1"
          role="group"
          :aria-label="t('compatibility.issues')"
          class="flex flex-wrap gap-2"
        >
          <Button
            v-for="category in categories"
            :key="category"
            size="sm"
            :variant="filter === category ? 'primary' : 'secondary'"
            :disabled="!groups[category].length"
            :aria-pressed="filter === category"
            @click="filter = category"
          >
            {{ t('compatibility.filters.' + category) }} · {{ groups[category].length }}
          </Button>
        </div>
        <CompatibilityFinding
          v-for="rule in analysis.comparison"
          v-show="filtered.includes(rule)"
          :revision="report.revision"
          :key="rule.id"
          :rule="rule"
          :target="targetLabel"
          :events="logs?.events[rule.id] ?? []"
          :expanded="expanded.has(rule.id)"
          @toggle="toggle(rule.id)"
        >
          <MigrationAssistant
            v-if="rule.guided && report.revision"
            :source="rule.id"
            :revision="report.revision"
            :can-save="lifecycle?.writableRevision === report.revision"
            @saved="lifecycle?.migrated($event)"
          />
        </CompatibilityFinding>
      </section>
      <div class="space-y-2 text-sm text-text-secondary">
        <p v-if="logs && !['none', 'unavailable'].includes(logs.source)">
          {{ t('compatibility.logSummary', { lines: logs.lines, source: logs.source }) }}
        </p>
        <p v-else-if="!loading">{{ t('compatibility.noLogs') }}</p>
        <p
          v-if="
            feature &&
            !loading &&
            !logs?.events[feature] &&
            !analysis.comparison.some((rule) => rule.id === feature)
          "
        >
          {{ t('compatibility.expired') }}
        </p>
        <Card
          v-if="historical.length"
          class="space-y-3"
        >
          <h3 class="font-semibold text-text-primary">{{ t('compatibility.historical') }}</h3>
          <p>{{ t('compatibility.historyHint') }}</p>
          <div
            v-for="[id, groups] in historical"
            :id="'finding-' + id"
            :key="id"
            class="border-t border-border pt-2"
          >
            <h4 class="font-medium text-text-primary">{{ title(id) }}</h4>
            <LogEvidence
              :id="id"
              :groups="groups"
            />
          </div>
        </Card>
      </div>
    </template>
  </div>
</template>
