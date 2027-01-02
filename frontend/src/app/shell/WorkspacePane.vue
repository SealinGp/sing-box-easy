<script setup lang="ts">
import { ref, computed, provide, reactive, shallowReactive, watch } from 'vue'
import NodeFlow from '../navigation/NodeFlow.vue'
import { FOCUS_PAGES } from '../../shared/focusTarget'
import { routeLocationKey, type RouteLocationNormalizedLoaded } from 'vue-router'
import { activation } from '../../shared/config/activation'
import ActivationNotice from '../../shared/config/ActivationNotice.vue'
import Button from '../../shared/ui/Button.vue'
import { editorHostKey, editorSavedKey } from '../../shared/ui/editor/editorContext'
import { workspaceKey } from '../../shared/ui/workspaceContext'
const nodePages: string[] = [
  FOCUS_PAGES.proxies,
  FOCUS_PAGES.outbounds,
  FOCUS_PAGES.nodeRules,
  FOCUS_PAGES.subscriptions,
]
const props = defineProps<{ route: RouteLocationNormalizedLoaded; active: boolean }>()
const emit = defineEmits<{ dirty: [value: boolean] }>()
// Each page sees its own route, including nested RouterViews and query links.
// A hidden DNS editor must not react to the active Connections URL.
const pageRoute = shallowReactive({ ...props.route })
watch(
  () => props.route,
  (route) => Object.assign(pageRoute, route),
)
provide(routeLocationKey, pageRoute)
const host = ref<HTMLElement>()
const editor = ref<symbol>()
provide(editorHostKey, { host, editor })
const saved = ref('')
const noticeVersion = ref(0)
provide(editorSavedKey, (name) => {
  saved.value = name
  noticeVersion.value++
  void activation.refresh(true)
})
watch(editor, (active) => {
  if (active) saved.value = ''
})
const dirty = reactive(new Map<symbol, boolean>())
provide(workspaceKey, {
  active: computed(() => props.active),
  setDirty: (key, value) => dirty.set(key, value),
  removeDraft: (key) => dirty.delete(key),
})
watch(
  () => [...dirty.values()].some(Boolean),
  (value) => emit('dirty', value),
  { flush: 'sync' },
)
</script>
<template>
  <section
    v-show="active"
    :inert="!active"
    class="relative flex min-h-0 min-w-0 flex-1 flex-col"
  >
    <div
      ref="host"
      class="contents"
    />
    <section
      v-if="saved && !editor"
      class="flex max-h-[30dvh] shrink-0 items-start gap-1 overflow-auto px-3 py-1"
    >
      <div class="min-w-0 flex-1">
        <ActivationNotice
          :key="noticeVersion"
          :message="$t('managed.editing.saved', { object: saved })"
        />
      </div>
      <Button
        size="sm"
        variant="ghost"
        @click="saved = ''"
      >
        {{ $t('common.close') }}
      </Button>
    </section>
    <div
      :inert="!!editor"
      class="workspace-pane"
      :class="{ 'workspace-pane-fill': pageRoute.path === '/dashboard/config' }"
    >
      <NodeFlow v-if="nodePages.includes(pageRoute.path)" />
      <RouterView :route="pageRoute" />
    </div>
  </section>
</template>
