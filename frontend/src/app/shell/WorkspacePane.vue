<script setup lang="ts">
import { ref, computed, provide, reactive, shallowReactive, watch } from 'vue'
import { routeLocationKey, type RouteLocationNormalizedLoaded } from 'vue-router'
import { editorHostKey } from '../../shared/ui/editor/editorContext'
import { workspaceKey } from '../../shared/ui/workspaceContext'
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
    <div
      :inert="!!editor"
      class="workspace-pane"
      :class="{ 'workspace-pane-fill': pageRoute.path === '/dashboard/config' }"
    >
      <RouterView :route="pageRoute" />
    </div>
  </section>
</template>
