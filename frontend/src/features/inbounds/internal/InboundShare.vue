<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Inbound } from '../../../shared/config/inbound'
import Button from '../../../shared/ui/Button.vue'
import CopyIcon from '../../../shared/ui/CopyIcon.vue'
import { ContextPanel } from '../../../shared/ui/volt'
import { shareDraft, shareableSelection, createShare, revokeShare } from './inboundShare'
const props = defineProps<{ inbounds: Inbound[] }>()
const { t, te } = useI18n()
const visible = ref(false),
  busy = ref(false),
  error = ref(''),
  link = ref('')
const rows = ref<ReturnType<typeof shareDraft>[]>([])
const chosen = computed(() => shareableSelection(rows.value))
const selectedCount = computed(() => rows.value.filter((row) => row.selected).length)
const recent = ref<{ id: string; expires_at: string }[]>([])
const storage = 'sbe-recent-node-shares'
function remember() {
  try {
    sessionStorage.setItem(storage, JSON.stringify(recent.value))
  } catch {}
}
function open(selection: string[]) {
  rows.value = props.inbounds.map((n) =>
    shareDraft(n, selection, location.hostname.replace(/^\[|\]$/g, '')),
  )
  try {
    recent.value = JSON.parse(sessionStorage.getItem(storage) || '[]').filter(
      (r: { expires_at: string }) => Date.parse(r.expires_at) > Date.now(),
    )
  } catch {
    recent.value = []
  }
  error.value = ''
  link.value = ''
  visible.value = true
}
defineExpose({ open })
function showError(err: unknown) {
  const message = err instanceof Error ? err.message : ''
  error.value = te(message) ? t(message) : message || t('common.error')
}
async function generate() {
  if (busy.value || !chosen.value.length) return
  busy.value = true
  error.value = ''
  try {
    const ticket = await createShare(chosen.value)
    link.value = location.origin + '/dashboard/inbounds#node-share=' + ticket.id + '.' + ticket.key
    recent.value.unshift({ id: ticket.id, expires_at: ticket.expires_at })
    remember()
  } catch (err) {
    showError(err)
  } finally {
    busy.value = false
  }
}
async function revoke(id: string) {
  busy.value = true
  error.value = ''
  try {
    await revokeShare(id)
    if (link.value.includes('#node-share=' + id + '.')) link.value = ''
    recent.value = recent.value.filter((x) => x.id !== id)
    remember()
  } catch (err) {
    showError(err)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <ContextPanel
    v-model:visible="visible"
    modal
    :closable="!busy"
    :dismissable="!busy"
    :close-on-escape="!busy"
    :header="t('nodeShare.title')"
    class="w-[calc(100vw-2rem)] max-w-xl"
  >
    <div class="space-y-4">
      <template v-if="!link">
        <p class="text-sm text-text-secondary">
          {{
            selectedCount > chosen.length
              ? t('nodeShare.selectionSummary', {
                  selected: selectedCount,
                  shareable: chosen.length,
                })
              : t('nodeShare.choose')
          }}
        </p>
        <div class="divide-y divide-border rounded-lg border border-border">
          <div
            v-for="row in rows"
            :key="row.tag"
            class="space-y-2 p-3"
          >
            <label class="flex min-w-0 items-center gap-2">
              <input
                v-model="row.selected"
                type="checkbox"
                :disabled="!!row.reason || busy"
                class="size-4 shrink-0 accent-primary-600"
              />
              <span class="min-w-0 flex-1 break-all font-medium">{{ row.tag }}</span>
              <span class="text-xs text-text-secondary">{{ row.type }}</span>
            </label>
            <p
              v-if="row.reason"
              class="text-xs text-text-secondary"
            >
              {{ t(row.reason) }}
            </p>
            <details v-else-if="row.selected">
              <summary class="cursor-pointer break-all text-sm text-text-secondary">
                {{ row.server }}:{{ row.port }}
                <span v-if="row.users.length">
                  ·
                  {{
                    row.users[row.user]?.name ||
                    row.users[row.user]?.username ||
                    t('clientExport.user')
                  }}
                </span>
              </summary>
              <div class="mt-2 grid gap-2 sm:grid-cols-2">
                <label class="text-xs">
                  {{ t('nodeShare.address') }}
                  <input
                    v-model="row.server"
                    required
                    class="mt-1 block w-full rounded-md border border-border bg-bg-secondary p-2 text-base"
                  />
                </label>
                <label class="text-xs">
                  {{ t('nodeShare.port') }}
                  <input
                    v-model.number="row.port"
                    type="number"
                    min="1"
                    max="65535"
                    inputmode="numeric"
                    class="mt-1 block w-full rounded-md border border-border bg-bg-secondary p-2 text-base"
                  />
                </label>
                <label
                  v-if="row.users.length > 1"
                  class="text-xs"
                >
                  {{ t('clientExport.user') }}
                  <select
                    v-model.number="row.user"
                    class="mt-1 block w-full rounded-md border border-border bg-bg-secondary p-2 text-base"
                  >
                    <option
                      v-for="(user, i) in row.users"
                      :key="i"
                      :value="i"
                    >
                      {{ user.name || user.username || i + 1 }}
                    </option>
                  </select>
                </label>
              </div>
            </details>
          </div>
        </div>
      </template>
      <div
        v-else
        class="space-y-2"
      >
        <p class="text-sm">{{ t('nodeShare.ready') }}</p>
        <div class="flex items-center gap-2">
          <input
            :value="link"
            readonly
            :aria-label="t('nodeShare.link')"
            class="min-w-0 flex-1 rounded-md border border-border bg-bg-secondary p-2 text-sm"
            @focus="($event.target as HTMLInputElement).select()"
          />
          <CopyIcon
            :text="link"
            :label="t('nodeShare.copy')"
          />
        </div>
      </div>
      <details
        v-if="recent.length"
        :open="!!link"
      >
        <summary class="cursor-pointer text-sm font-medium">{{ t('nodeShare.recent') }}</summary>
        <div
          v-for="r in recent"
          :key="r.id"
          class="flex items-center justify-between gap-3 py-1 text-sm"
        >
          <span>
            {{ t('nodeShare.expires', { time: new Date(r.expires_at).toLocaleTimeString() }) }}
          </span>
          <Button
            size="sm"
            variant="ghost"
            :disabled="busy"
            @click="revoke(r.id)"
          >
            {{ t('nodeShare.revoke') }}
          </Button>
        </div>
      </details>
      <p
        v-if="error"
        role="alert"
        class="text-sm text-danger"
      >
        {{ error }}
      </p>
    </div>
    <template #footer>
      <Button
        variant="secondary"
        :disabled="busy"
        @click="visible = false"
      >
        {{ t('common.close') }}
      </Button>
      <Button
        v-if="!link"
        variant="primary"
        :loading="busy"
        :disabled="!chosen.length"
        @click="generate"
      >
        {{ t('nodeShare.generate', { count: chosen.length }) }}
      </Button>
    </template>
  </ContextPanel>
</template>
