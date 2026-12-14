<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import { useConfirm } from '../../shared/ui/useConfirm'
import Card from '../../shared/ui/Card.vue'
import Button from '../../shared/ui/Button.vue'
import Alert from '../../shared/ui/Alert.vue'
import { coreProfile } from '../../shared/config/coreProfile'
import {
  changes,
  type ChangeStatus,
  type Options,
  type Revisions,
} from '../../shared/config/downloads/client'
import RevisionSummary from '../../shared/config/downloads/RevisionSummary.vue'

const DependencyReview = defineAsyncComponent(() => import('./DependencyReview.vue'))
const ChangeForm = defineAsyncComponent(
  () => import('../../shared/config/downloads/ChangeForm.vue'),
)
const dependencies = ref(false)
function revealDependencies(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) dependencies.value = true
}

const statusPanel = ref<HTMLElement>()
const { t, te } = useI18n()
const { confirm } = useConfirm()
const active = useWorkspaceActive()
const options = ref<Options>()
const evidence = ref<Revisions>()
const status = ref<ChangeStatus>()
const opened = ref(false)
const busy = ref(false)
const starting = ref(false)
const error = ref('')
const supported = computed(() => !!coreProfile.info.value?.compatibility?.download_clients)
const legacy = computed(
  () =>
    coreProfile.info.value?.compatibility?.rules.find((r) => r.id === 'download_detour')?.locations
      ?.length,
)
let generation = 0
async function load() {
  const request = ++generation
  error.value = ''
  try {
    const [result, current, history] = await Promise.all([
      changes.options(),
      changes.current(),
      changes.revisions(),
    ])
    if (request !== generation) return
    evidence.value = history
    status.value = current.id ? current : undefined
    options.value = result
  } catch (e) {
    if (request === generation) fail(e)
  }
}
function fail(e: unknown) {
  const key = 'downloads.errors.' + (e instanceof Error ? e.message : '')
  error.value = t(te(key) ? key : 'downloads.errors.unavailable')
}
watch(
  [active, coreProfile.info],
  ([visible, value]) => {
    if (visible && value?.compatibility?.revision && !busy.value && !starting.value) void load()
  },
  { immediate: true },
)
async function saved(result: ChangeStatus) {
  opened.value = false
  status.value = result
  await load()
}
async function activate() {
  const id = status.value?.id
  if (!id || starting.value) return
  starting.value = true
  try {
    if (
      !(await confirm({
        message: t('downloads.confirm'),
        confirmLabel: t('downloads.activate'),
        tone: 'danger',
      }))
    )
      return
    error.value = ''
    status.value = await changes.activate(id)
    await load()
    void coreProfile.refresh()
  } catch (e) {
    fail(e)
  } finally {
    starting.value = false
  }
}
const writableRevision = computed(() =>
  supported.value &&
  !opened.value &&
  !starting.value &&
  !busy.value &&
  !error.value &&
  status.value?.state !== 'pending' &&
  options.value?.can_write
    ? options.value.revision
    : '',
)
async function migrated(result: ChangeStatus) {
  await saved(result)
  statusPanel.value?.scrollIntoView({ block: 'nearest' })
}
defineExpose({ writableRevision, migrated })
</script>
<template>
  <Card v-if="evidence">
    <RevisionSummary :value="evidence" />
  </Card>
  <Card
    v-if="legacy || status || error"
    class="space-y-3"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h3 class="font-semibold">
        {{
          t(
            status?.mode === 'migration' && !opened
              ? 'downloads.assistant'
              : status?.mode === 'rename' && !opened
                ? 'lifecycle.rename'
                : 'downloads.migration',
          )
        }}
      </h3>
      <Button
        v-if="
          legacy && supported && !opened && options?.groups.length && status?.state !== 'pending'
        "
        size="sm"
        :disabled="starting"
        @click="opened = true"
      >
        {{ t('downloads.plan') }}
      </Button>
    </div>
    <Alert
      v-if="!supported && legacy"
      type="info"
    >
      {{ t('downloads.errors.unsupported') }}
    </Alert>
    <Alert
      v-if="error"
      type="error"
    >
      {{ error }}
      <Button
        variant="secondary"
        size="sm"
        @click="load"
      >
        {{ t('compatibility.refresh') }}
      </Button>
    </Alert>
    <div
      ref="statusPanel"
      v-if="status && !opened"
      class="space-y-2 text-sm"
      role="status"
    >
      <Alert
        :type="
          status.state === 'failed' ? 'error' : status.state === 'verified' ? 'success' : 'warning'
        "
      >
        {{ t('downloads.state.' + (starting ? 'starting' : status.state)) }}
        <span
          v-if="status.failure"
          class="block"
        >
          {{ t('downloads.errors.' + status.failure) }}
        </span>
        <span
          v-if="status.state === 'verified'"
          class="block"
        >
          {{ t('downloads.evidence', { pid: status.pid }) }}
          {{ status.checked_controller ? t('downloads.controller') : '' }}
        </span>
      </Alert>
      <div class="flex flex-wrap items-center gap-3">
        <RouterLink
          :to="{ path: '/dashboard/config', query: { backup: status.backup } }"
          class="font-medium text-primary hover:underline"
        >
          {{ t('downloads.backup', { id: status.backup }) }}
        </RouterLink>
        <RouterLink
          to="/dashboard/logs"
          class="font-medium text-primary hover:underline"
        >
          {{ t('compatibility.logs') }}
        </RouterLink>
        <RouterLink
          to="/dashboard/diagnostics"
          class="font-medium text-primary hover:underline"
        >
          {{ t('nav.diagnostics') }}
        </RouterLink>
        <Button
          v-if="status.state === 'pending' && options?.can_write"
          size="sm"
          :loading="starting"
          @click="activate"
        >
          {{ t('downloads.activate') }}
        </Button>
      </div>
    </div>
    <ChangeForm
      v-if="opened && options"
      :key="options.revision"
      :options="options"
      @reload="load"
      @busy="busy = $event"
      @cancel="opened = false"
      @saved="saved"
    />
  </Card>
  <details
    v-if="options?.entities"
    v-show="!opened"
    @toggle="revealDependencies"
    class="rounded-surface border border-border bg-bg-secondary"
  >
    <summary
      class="cursor-pointer rounded-surface p-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary"
    >
      {{ t('lifecycle.dependencies') }}
    </summary>
    <DependencyReview
      v-if="dependencies"
      :key="options.revision"
      :options="options"
      :allow-save="supported && status?.state !== 'pending' && !starting"
      @saved="saved"
      @reload="load"
    />
  </details>
</template>
