<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowsRightLeftIcon } from '@heroicons/vue/24/outline'
import { endpoints, type EndpointSummary, type Endpoint } from './client'
import EndpointEditor from './EndpointEditor.vue'
import Button from '../../shared/ui/Button.vue'
import { useConfirm } from '../../shared/ui/useConfirm'
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import { useFocusTarget } from '../../shared/ui/useFocusTarget'
import { focusLink, FOCUS_PAGES } from '../../shared/focusTarget'
import { useEndpointActions } from '../../shared/config/endpointActions'
import { useConfigCatalog } from '../../shared/config/catalog'
import { activation } from '../../shared/config/activation'
import ActivationNotice from '../../shared/config/ActivationNotice.vue'

const { t } = useI18n()
const { confirm } = useConfirm()
const actions = useEndpointActions()
const catalog = useConfigCatalog()
const items = ref<EndpointSummary[]>([])
const busy = ref(false)
const message = ref('')
const error = ref('')
const editor = ref<{ item?: Endpoint }>()
const { isFocused } = useFocusTarget(() => !busy.value && items.value.length > 0)
const active = useWorkspaceActive()
watch(
  [active, () => activation.current.value?.saved],
  () => {
    if (active.value && !editor.value) void load()
  },
  { immediate: true },
)
async function load() {
  busy.value = true
  error.value = ''
  try {
    items.value = await endpoints.list()
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
async function edit(tag: string) {
  busy.value = true
  error.value = ''
  try {
    editor.value = { item: await endpoints.detail(tag) }
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
async function saved(tag: string) {
  editor.value = undefined
  message.value = t('ep.saved', { tag })
  activation.schedule()
  await load()
}
async function remove(tag: string) {
  if (!(await confirm({ message: t('ep.confirm', { tag }), action: 'delete', tone: 'danger' })))
    return
  busy.value = true
  try {
    await endpoints.remove(tag)
    await catalog.fetchOutbounds().catch(() => undefined)
    await saved(tag)
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
function link(path: string, owner: string) {
  if (path.startsWith('endpoints[')) return focusLink(FOCUS_PAGES.endpoints, owner)
  if (path.startsWith('outbounds[')) return focusLink(FOCUS_PAGES.outbounds, owner)
  if (path.startsWith('inbounds[')) return focusLink(FOCUS_PAGES.inbounds, owner)
  if (path.startsWith('dns.')) return '/dashboard/dns'
  if (path.startsWith('route.'))
    return path === 'route.final' ? '/dashboard/route/final-policy' : '/dashboard/route/rules'
  return '/dashboard/config'
}
</script>
<template>
  <div class="page-shell space-y-3">
    <div class="flex items-center justify-between gap-2">
      <p class="text-sm text-text-secondary">{{ t('ep.intro') }}</p>
      <Button
        v-if="actions?.admin.value"
        size="sm"
        class="shrink-0"
        :disabled="busy"
        @click="editor = {}"
      >
        + {{ t('ep.create') }}
      </Button>
    </div>
    <ActivationNotice
      v-if="message"
      :message="message"
    />
    <p
      v-if="error"
      role="alert"
      class="text-danger"
    >
      {{ error }}
      <Button
        size="sm"
        variant="secondary"
        @click="load"
      >
        {{ t('ep.retry') }}
      </Button>
    </p>
    <p
      v-if="busy"
      class="text-sm"
    >
      {{ t('common.loading') }}
    </p>
    <p
      v-else-if="!items.length && !error"
      class="rounded-xl border border-dashed border-border p-6 text-center text-sm text-text-secondary"
    >
      {{ t('ep.empty') }}
    </p>
    <div class="grid items-start gap-3 lg:grid-cols-2">
      <article
        v-for="(ep, i) in items"
        :key="i"
        class="min-w-0 space-y-3 rounded-xl border border-border bg-bg-primary p-4 text-sm"
        :class="{ 'focus-target': isFocused(ep.tag) }"
      >
        <div class="flex items-center gap-3">
          <ArrowsRightLeftIcon class="size-5 shrink-0 text-primary" />
          <div class="min-w-0 flex-1">
            <h3 class="wrap-anywhere font-semibold">{{ ep.tag || t('ep.untagged') }}</h3>
            <span class="text-xs text-text-secondary">{{ ep.type }}</span>
          </div>
          <div
            v-if="actions?.admin.value && ep.tag"
            class="flex shrink-0 gap-1"
          >
            <Button
              size="sm"
              variant="secondary"
              :disabled="busy"
              @click="edit(ep.tag)"
            >
              {{ t('common.edit') }}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              :disabled="busy || !!ep.references?.length || !!ep.groups?.length"
              @click="remove(ep.tag)"
            >
              {{ t('common.delete') }}
            </Button>
          </div>
          <RouterLink
            v-else-if="!ep.tag"
            to="/dashboard/config"
            class="text-primary"
          >
            JSON
          </RouterLink>
        </div>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span
            v-if="ep.address?.length"
            class="wrap-anywhere font-mono"
          >
            {{ ep.address.join(' · ') }}
          </span>
          <span v-if="ep.listen_port">{{ t('ep.listen') }} {{ ep.listen_port }}</span>
          <span v-if="ep.type === 'wireguard'">{{ t('ep.peer') }} × {{ ep.peers }}</span>
        </div>
        <details class="border-t border-border pt-2 text-xs">
          <summary class="cursor-pointer font-medium">
            {{ t('ep.refs') }} · {{ (ep.references?.length ?? 0) + (ep.groups?.length ?? 0) }}
          </summary>
          <div class="mt-2 grid gap-2 wrap-anywhere text-primary">
            <RouterLink
              v-for="g in ep.groups"
              :key="g"
              :to="focusLink(FOCUS_PAGES.nodeRules, g)"
            >
              {{ t('ep.group') }} · {{ g }}
            </RouterLink>
            <RouterLink
              v-for="r in ep.references"
              :key="r.path"
              :to="link(r.path, r.owner.tag)"
            >
              {{ r.owner.tag }} {{ r.path }}
            </RouterLink>
          </div>
          <p
            v-if="ep.references?.length || ep.groups?.length"
            class="mt-2 text-text-secondary"
          >
            {{ t('ep.blocked') }}
          </p>
        </details>
      </article>
    </div>
    <EndpointEditor
      v-if="editor"
      :item="editor.item"
      @close="editor = undefined"
      @saved="saved"
    />
  </div>
</template>
