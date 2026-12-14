<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { serviceControlService } from './client'
import { coreProfile, reviewProfile } from '../../shared/config/coreProfile'
import type { CoreInfo } from '../../shared/config/coreInfo'
import { useConfirm } from '../../shared/ui/useConfirm'
import { ApiError, Code } from '../../shared/runtime/envelope'
import { type InstallTask } from '../../shared/system/tasks'
import Card from '../../shared/ui/Card.vue'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import Alert from '../../shared/ui/Alert.vue'
import Skeleton from '../../shared/ui/Skeleton.vue'
import StatusIndicator from '../../shared/ui/StatusIndicator.vue'

const { t } = useI18n()
const { confirm } = useConfirm()
const status = ref<{ installed: boolean; version: string } | null>(null)
const checking = ref(true)
const version = ref('')
const beta = ref(false)
const task = ref<InstallTask | null>(null)
const error = ref('')
const busy = ref(false)
const targetVersion = computed(() => version.value.trim().replace(/^v/, ''))
const preview = computed(() => reviewProfile(coreProfile.info.value, targetVersion.value))

function reviewText(info?: CoreInfo) {
  const review = reviewProfile(info, targetVersion.value)
  if (!review.reviewed) return t('compatibility.untested')
  return t('compatibility.preview', {
    version: targetVersion.value,
    count: review.changes.length,
    blockers: review.blockers.length,
  })
}

const taskKey = 'sbe-core-install-task'
const pendingTask = ref<string | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false
const taskTone = computed(() =>
  task.value?.status === 'failed'
    ? 'danger'
    : task.value?.status === 'completed'
      ? 'success'
      : 'info',
)

function rememberTask(id: string | null) {
  pendingTask.value = id
  try {
    if (id) localStorage.setItem(taskKey, id)
    else localStorage.removeItem(taskKey)
  } catch {
    /* Storage is optional. */
  }
}
async function refresh() {
  checking.value = true
  try {
    const { data } = await serviceControlService.getInstallStatus()
    if (disposed) return
    status.value = data
    void coreProfile.refresh()
    if (!version.value && data.installed) version.value = data.version
  } catch (err) {
    if (!disposed)
      error.value = err instanceof Error ? err.message : t('workspace.core.statusFailed')
  } finally {
    checking.value = false
  }
}
async function poll(id: string) {
  try {
    const { data } = await serviceControlService.getInstallTask(id)
    if (disposed) return
    task.value = data
    if (data.status === 'completed' || data.status === 'failed') {
      busy.value = false
      rememberTask(null)
      if (data.status === 'completed') await refresh()
      return
    }
    timer = setTimeout(() => void poll(id), 2000)
  } catch (err) {
    if (disposed) return
    busy.value = false
    error.value = err instanceof Error ? err.message : t('workspace.core.taskFailed')
    if (err instanceof ApiError && err.code === Code.NotFound) rememberTask(null)
    // Keep the task ID so refreshing or returning to Settings can reconnect.
  }
}
async function install(update = false) {
  if (busy.value || checking.value || pendingTask.value || !status.value) return
  checking.value = true
  try {
    const latest = await coreProfile.refresh()
    if (disposed) return
    const proceed = await confirm({
      message: reviewText(latest) + ' · ' + t('workspace.core.confirm'),
      confirmLabel: t(update ? 'workspace.core.update' : 'workspace.core.reinstall'),
      tone: preview.value.blockers.length ? 'danger' : 'primary',
    })
    if (!proceed || disposed) return
  } finally {
    checking.value = false
  }
  busy.value = true
  error.value = ''
  task.value = null
  try {
    const target = version.value.trim() || undefined
    const { data } = await (update
      ? serviceControlService.updateSingBox(target, beta.value)
      : serviceControlService.installSingBox(target, beta.value))
    rememberTask(data.task_id)
    if (disposed) return
    task.value = { id: data.task_id, status: 'running', message: data.message }
    await poll(data.task_id)
  } catch (err) {
    if (disposed) return
    busy.value = false
    error.value = err instanceof Error ? err.message : t('workspace.core.failed')
  }
}
onMounted(async () => {
  await refresh()
  let id: string | null = null
  try {
    id = localStorage.getItem(taskKey)
  } catch {
    /* Storage is optional. */
  }
  if (id && !disposed) {
    pendingTask.value = id
    busy.value = true
    await poll(id)
  }
})
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
})
</script>

<template>
  <Card
    id="sing-box-core"
    :title="t('workspace.core.title')"
    class="space-y-4 scroll-mt-6"
  >
    <p class="text-sm text-text-secondary">{{ t('workspace.core.description') }}</p>
    <div
      class="min-h-6"
      :aria-busy="checking"
    >
      <Skeleton
        v-if="checking"
        class="h-5 w-40"
        :aria-label="t('workspace.core.checking')"
      />
      <div
        v-else-if="status"
        class="flex items-center justify-between gap-3"
      >
        <StatusIndicator :variant="status.installed ? 'success' : 'secondary'">
          {{ t(status.installed ? 'workspace.core.installed' : 'workspace.core.missing') }}
        </StatusIndicator>
        <span
          v-if="status.installed"
          class="font-mono text-sm text-text-primary"
        >
          {{ status.version }}
        </span>
      </div>
    </div>
    <Input
      v-model="version"
      :label="t('workspace.core.version')"
      :hint="t('workspace.core.versionHint')"
      placeholder="1.14.0"
      :disabled="busy || checking"
    />
    <label class="flex items-center gap-2 text-sm text-text-primary">
      <input
        v-model="beta"
        type="checkbox"
        :disabled="busy || checking"
        class="h-4 w-4 accent-primary"
      />
      {{ t('workspace.core.beta') }}
    </label>
    <div class="space-y-1 rounded-control border border-border p-3 text-sm">
      <p :class="preview.blockers.length ? 'text-danger' : 'text-text-secondary'">
        {{ reviewText(coreProfile.failed.value ? undefined : coreProfile.info.value) }}
      </p>
      <RouterLink
        :to="{
          path: '/dashboard/config/compatibility',
          query: { target: targetVersion || 'default' },
        }"
        class="inline-block font-medium text-primary hover:underline"
      >
        {{ t('compatibility.title') }} →
      </RouterLink>
    </div>
    <Alert
      v-if="error"
      type="error"
      closable
      @close="error = ''"
    >
      {{ error }}
    </Alert>
    <div
      v-if="task || busy"
      class="min-h-24 space-y-2 rounded-control border border-border bg-bg-tertiary p-3"
      :aria-busy="busy"
    >
      <StatusIndicator
        :variant="taskTone"
        :busy="busy"
      >
        {{
          t(
            busy
              ? 'workspace.core.progress'
              : task?.status === 'completed'
                ? 'workspace.core.done'
                : task?.status === 'failed'
                  ? 'workspace.core.failed'
                  : 'workspace.core.taskFailed',
          )
        }}
      </StatusIndicator>
      <pre
        role="log"
        aria-live="polite"
        class="max-h-40 whitespace-pre-wrap break-words font-mono text-xs text-text-secondary"
        >{{ task?.error || task?.message || t('common.loading') }}</pre
      >
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        :loading="busy"
        :disabled="checking || !status || !!pendingTask"
        @click="install()"
      >
        {{ t(status?.installed ? 'workspace.core.reinstall' : 'workspace.core.install') }}
      </Button>
      <Button
        v-if="status?.installed"
        variant="secondary"
        :disabled="busy || checking || !!pendingTask"
        @click="install(true)"
      >
        {{ t('workspace.core.update') }}
      </Button>
      <Button
        v-if="pendingTask && !busy"
        variant="secondary"
        @click="
          () => {
            busy = true
            error = ''
            if (pendingTask) poll(pendingTask)
          }
        "
      >
        {{ t('workspace.core.reconnect') }}
      </Button>
      <Button
        variant="ghost"
        :disabled="busy || checking"
        @click="refresh"
      >
        {{ t('workspace.core.refresh') }}
      </Button>
    </div>
  </Card>
</template>
