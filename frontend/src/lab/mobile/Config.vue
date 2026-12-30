<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PlusIcon, ChevronRightIcon, ArrowPathIcon } from '@heroicons/vue/24/outline'
import { useMobile } from './useMobile'
import {
  applyDraft,
  entry,
  groups,
  inboundTypes,
  outboundTypes,
  parseOutbound,
  subscriptionNodes,
  technical,
  validate,
  type Entry,
  type Kind,
} from './model'
import Search from './Search.vue'
import Sheet from './Sheet.vue'
const { state, page, t, panel, show, close, update } = useMobile()
const kind = page.value as Kind
const subs = kind === 'subscriptions'
const inbound = kind === 'inbounds'
const query = ref('')
const rows = computed(() => state.items.filter((r) => r.kind === kind))
const matches = computed(() =>
  rows.value.filter((r) =>
    [r.name, r.address, subs ? '' : r.type]
      .join(' ')
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  ),
)
const current = ref('new')
const draftKey = computed(() => kind + current.value)
const draft = computed(() => state.drafts[draftKey.value])
const saved = computed(() => rows.value.find((r) => r.id === draft.value?.id))
const updating = computed(() => Boolean(saved.value?.progress))
const relatedGroups = computed(() => {
  const nodeId = draft.value?.nodeId
  return nodeId ? groups.filter((g) => g.options.includes(nodeId)) : []
})
const provider = computed(() => state.items.find((r) => r.id === draft.value?.subscriptionId))
const subscriptionInUse = computed(
  () => subs && !!saved.value && subscriptionNodes(state.items, saved.value.id).length > 0,
)
const validation = computed(() => (draft.value ? validate(draft.value, state.items) : 'name'))
const attempted = ref(new Set<string>())
const error = computed(() => (attempted.value.has(draftKey.value) ? validation.value : ''))
const preview = computed(() =>
  draft.value && !validation.value ? JSON.stringify(technical(draft.value), null, 2) : '',
)
const copied = ref<'copied' | 'copyFailed' | ''>('')
const deleting = ref(false)
const importSample =
  '{"type":"socks","tag":"Edge 02","server":"edge.example.com","server_port":1080}'
const raw = ref(importSample)
const importError = ref(false)
const importParsed = ref(false)
const importing = computed(() => current.value === 'import' && !importParsed.value)
const editing = computed(() => !!saved.value)

watch(preview, () => {
  copied.value = ''
})

function open(item?: Entry, importMode = false) {
  current.value = item ? String(item.id) : importMode ? 'import' : 'new'
  if (!draft.value) {
    const nextId =
      Math.max(
        0,
        ...state.items.map((r) => r.id),
        ...Object.values(state.drafts).map((r) => r.id),
      ) + 1
    state.drafts[draftKey.value] = item ? { ...item } : entry(kind, nextId)
  }
  copied.value = ''
  deleting.value = false
  void show('editor')
}

function parse() {
  const fields = parseOutbound(raw.value)
  importError.value = !fields
  if (!fields || !draft.value) return
  Object.assign(draft.value, fields)
  attempted.value.add(draftKey.value)
  importParsed.value = true
}

function cancel() {
  delete state.drafts[draftKey.value]
  attempted.value.delete(draftKey.value)
  if (current.value === 'import') {
    raw.value = importSample
    importError.value = false
    importParsed.value = false
  }
  close()
}

function save() {
  const d = draft.value
  attempted.value.add(draftKey.value)
  if (!d || d.managed || validation.value || updating.value) return
  if (saved.value) applyDraft(saved.value, d)
  else {
    const item = entry(kind, d.id)
    applyDraft(item, d)
    state.items.unshift(item)
  }
  query.value = ''
  cancel()
}

function remove() {
  const item = saved.value
  if (!item || item.managed || updating.value || subscriptionInUse.value) return
  if (!deleting.value) {
    deleting.value = true
    return
  }
  state.items = state.items.filter((r) => r.id !== item.id)
  cancel()
}

function updateAll() {
  rows.value.forEach(update)
}

function updateStatus(item: Entry) {
  if (item.progress) return t('progress') + ' ' + item.progress + '%'
  if (item.failed) return t('failed')
  if (item.updated) return t('updated')
  return t(item.quota ? 'ago' : 'notUpdated')
}

async function copyPreview() {
  const json = preview.value
  try {
    await navigator.clipboard.writeText(json)
    if (preview.value === json) copied.value = 'copied'
  } catch {
    if (preview.value === json) copied.value = 'copyFailed'
  }
}
</script>
<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-3">
      <Search
        v-model="query"
        class="min-w-40"
      />
      <button
        v-if="kind === 'outbounds'"
        class="min-h-11 shrink-0 text-primary"
        @click="open(undefined, true)"
      >
        {{ t('import') }}
      </button>
      <button
        v-if="subs && rows.length"
        class="min-h-11 shrink-0 text-primary"
        :disabled="rows.some((r) => r.progress)"
        @click="updateAll"
      >
        {{ t('refreshAll') }}
      </button>
      <button
        class="flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-primary px-3 text-on-primary"
        @click="open()"
      >
        <PlusIcon class="size-5" />
        {{ t(state.drafts[kind + 'new'] ? 'draft' : 'add') }}
      </button>
    </div>
    <p
      v-if="!matches.length"
      class="py-12 text-center"
    >
      {{ t(rows.length ? 'unavailable' : 'empty') }}
    </p>
    <template v-if="subs">
      <article
        v-for="r in matches"
        :key="r.id"
        class="rounded-2xl bg-bg-secondary px-4 pt-2 pb-1"
      >
        <button
          class="flex min-h-12 w-full items-center gap-2 text-left"
          @click="open(r)"
        >
          <strong class="flex-1 truncate text-xl">{{ r.name }}</strong>
          <span class="text-sm text-text-secondary">
            {{ subscriptionNodes(state.items, r.id).length }} {{ t('nodes') }}
          </span>
          <ChevronRightIcon class="size-4" />
        </button>
        <template v-if="r.quota">
          <div
            class="my-2 h-1.5 overflow-hidden rounded-full bg-border-light"
            aria-hidden="true"
          >
            <div
              class="h-full rounded-full"
              :class="r.quota.used / r.quota.total >= 0.8 ? 'bg-warning' : 'bg-primary'"
              :style="{ width: (r.quota.used / r.quota.total) * 100 + '%' }"
            />
          </div>
          <p class="flex flex-wrap justify-between gap-1 text-sm text-text-secondary">
            <span>{{ r.quota.used }} / {{ r.quota.total }} GB</span>
            <span>{{ t('expiresAt') }} {{ r.quota.expires }}</span>
          </p>
        </template>
        <div class="mt-3 flex items-center justify-between border-t border-border-light">
          <span
            role="status"
            :class="r.failed ? 'text-danger' : 'text-text-secondary'"
            class="text-sm"
          >
            {{ updateStatus(r) }}
          </span>
          <button
            class="flex min-h-12 items-center gap-1 font-semibold text-primary"
            :disabled="!!r.progress"
            @click="update(r)"
          >
            <ArrowPathIcon
              class="size-4"
              :class="{ 'motion-safe:animate-spin': r.progress }"
            />
            {{ t(r.failed ? 'retry' : 'refresh') }}
          </button>
        </div>
      </article>
    </template>
    <div
      v-else-if="matches.length"
      class="divide-y divide-border-light rounded-2xl bg-bg-secondary px-4"
    >
      <button
        v-for="r in matches"
        :key="r.id"
        class="flex min-h-[76px] w-full items-center gap-3 text-left"
        @click="open(r)"
      >
        <span class="grid min-w-0 flex-1 gap-1">
          <strong class="truncate text-lg font-semibold">{{ r.name }}</strong>
          <span class="truncate font-mono text-sm text-text-secondary">
            {{ r.address }}:{{ r.port }}
          </span>
        </span>
        <span class="rounded-lg bg-primary/10 px-2 py-1 text-sm font-medium text-primary">
          {{ r.type }}
        </span>
        <ChevronRightIcon class="size-4" />
      </button>
    </div>
    <Sheet
      v-if="page === kind && panel === 'editor' && draft"
      :title="
        t(current === 'import' ? 'import' : draft.managed ? 'detail' : editing ? 'edit' : 'add') +
        ' · ' +
        t(kind)
      "
      full
    >
      <div
        v-if="importing"
        class="space-y-4"
      >
        <textarea
          v-model="raw"
          aria-label="JSON"
          class="h-56 w-full p-3! font-mono"
          @input="importError = false"
        />
        <p
          v-if="importError"
          role="alert"
          class="text-danger"
        >
          {{ t('invalid') }} · HTTP / SOCKS · type, tag, server, server_port
        </p>
        <div class="flex gap-3">
          <button
            class="min-h-12 flex-1 rounded-xl bg-bg-tertiary"
            @click="cancel"
          >
            {{ t('cancel') }}
          </button>
          <button
            class="min-h-12 flex-1 rounded-xl bg-primary text-on-primary"
            @click="parse"
          >
            {{ t('preview') }}
          </button>
        </div>
      </div>
      <form
        v-else
        class="space-y-4 [&_input:not([type=checkbox])]:px-3! [&_input:not([type=checkbox])]:min-h-11 [&_input:not([type=checkbox])]:w-full [&_label]:grid [&_label]:gap-2 [&_select]:min-h-11 [&_select]:w-full [&_small]:text-danger"
        novalidate
        @submit.prevent="save"
      >
        <fieldset
          :disabled="draft.managed"
          class="space-y-4"
        >
          <label>
            {{ t('name') }}
            <input v-model="draft.name" />
            <small v-if="error === 'name' || error === 'duplicate'">
              {{ t(error === 'name' ? 'invalid' : 'duplicate') }}
            </small>
          </label>
          <label v-if="!subs">
            {{ t('type') }}
            <select v-model="draft.type">
              <option
                v-for="type in draft.managed
                  ? [draft.type]
                  : inbound
                    ? inboundTypes
                    : outboundTypes"
                :key="type"
              >
                {{ type }}
              </option>
            </select>
          </label>
          <label>
            {{ t(subs ? 'link' : inbound ? 'listen' : 'server') }}
            <input
              v-model.trim="draft.address"
              autocapitalize="off"
              :type="subs ? 'url' : 'text'"
            />
            <small v-if="error === 'address'">{{ t('invalid') }}</small>
          </label>
          <label v-if="!subs">
            {{ t('port') }}
            <input
              v-model.number="draft.port"
              type="number"
              inputmode="numeric"
            />
            <small v-if="error === 'port'">{{ t('invalid') }} · 1–65535</small>
          </label>
          <template v-if="subs">
            <label class="min-h-11 grid-cols-[1fr_auto] items-center">
              {{ t('automatic') }}
              <input
                v-model="draft.automatic"
                type="checkbox"
                class="size-5"
              />
            </label>
            <label v-if="draft.automatic">
              {{ t('interval') }}
              <input
                v-model.trim="draft.interval"
                placeholder="1h, 24h, 7d, 2w"
              />
              <small v-if="error === 'interval'">{{ t('invalid') }} · 1h, 24h, 7d, 2w</small>
            </label>
          </template>
        </fieldset>
        <details>
          <summary class="min-h-11 cursor-pointer font-semibold text-primary">JSON</summary>
          <template v-if="preview">
            <pre class="rounded-xl bg-bg-primary p-3 text-sm whitespace-pre-wrap wrap-anywhere">{{
              preview
            }}</pre>
            <button
              type="button"
              class="min-h-11 px-2 text-primary"
              @click="copyPreview"
            >
              {{ t('copy') }}
            </button>
            <span
              v-if="copied"
              role="status"
              class="text-sm text-text-secondary"
            >
              {{ t(copied) }}
            </span>
          </template>
          <p
            v-else
            class="text-sm text-text-secondary"
          >
            {{ t('previewUnavailable') }}
          </p>
        </details>
        <div
          v-if="draft.managed"
          class="space-y-2"
        >
          <p class="text-text-secondary">
            {{ t('readonly') }}
            <template v-if="provider">· {{ provider.name }}</template>
          </p>
          <p
            v-for="g in relatedGroups"
            :key="g.name"
            class="rounded-lg bg-bg-tertiary p-3"
          >
            {{ g.name }} → {{ draft.name }}
          </p>
        </div>
        <template v-else>
          <p
            v-if="subs && saved"
            role="status"
            :class="saved.failed ? 'text-danger' : 'text-text-secondary'"
          >
            {{ updateStatus(saved) }}
          </p>
          <div class="flex gap-3">
            <button
              type="button"
              class="min-h-12 flex-1 rounded-xl bg-bg-tertiary"
              @click="cancel"
            >
              {{ t('cancel') }}
            </button>
            <button
              class="min-h-12 flex-1 rounded-xl bg-primary text-on-primary"
              :disabled="updating"
            >
              {{ t('save') }}
            </button>
          </div>
          <button
            v-if="editing"
            type="button"
            class="min-h-12 w-full text-danger"
            :disabled="updating || subscriptionInUse"
            @click="remove"
          >
            {{ t(deleting ? 'confirm' : 'remove') }}
          </button>
          <p
            v-if="subscriptionInUse"
            class="text-center text-sm text-text-secondary"
          >
            {{ t('subscriptionInUse') }}
          </p>
        </template>
      </form>
    </Sheet>
  </div>
</template>
