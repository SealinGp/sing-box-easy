import { nextTick, computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { useWorkspaceActive } from '../../../shared/ui/workspaceContext'
import type MonacoEditor from '../../../shared/ui/MonacoEditor.vue'
import { locateField } from './fieldLink'

export function useFieldJump(
  content: Ref<string>,
  dirty: Ref<boolean>,
  revision: Ref<string>,
  loading: Ref<boolean>,
) {
  const route = useRoute()
  const active = useWorkspaceActive()
  const editor = shallowRef<InstanceType<typeof MonacoEditor>>()
  const fieldPath = computed(() =>
    typeof route.query.field === 'string' ? route.query.field.slice(0, 513) : '',
  )
  const fieldNotice = ref('')
  // Resolve once per navigation or editor mount. Never move the cursor on
  // keystrokes or change a draft that was open before the jump.
  watch(
    [active, editor, fieldPath, () => route.query.revision, loading],
    async ([visible, target, path, expected, pending], _, onCleanup) => {
      fieldNotice.value = ''
      if (!visible || !target || !path || pending) return
      let cancelled = false
      onCleanup(() => {
        cancelled = true
      })
      // A template ref resolves before Monaco creates its model on mount.
      await nextTick()
      if (cancelled) return
      if (dirty.value) {
        fieldNotice.value = 'draftKept'
        return
      }
      if (!expected || revision.value !== expected) {
        fieldNotice.value = 'changedField'
        return
      }
      const hit = locateField(content.value, path)
      fieldNotice.value = hit && target.reveal(hit.offset, hit.length) ? 'located' : 'changedField'
    },
    { flush: 'post' },
  )
  return { editor, fieldPath, fieldNotice }
}
