import { provide, ref, shallowRef, onMounted, nextTick } from 'vue'
import { canManageDNS as canManage } from '../canManageDNS'
import { endpointActionsKey } from '../../shared/config/endpointActions'
export function useEndpointEditor() {
  const admin = ref(false)
  onMounted(
    () =>
      void canManage()
        .then((allowed) => (admin.value = allowed))
        .catch(() => {}),
  )
  const editor = shallowRef<{
    done: (tag: string) => void
    suggestion?: string
    origin: Element | null
  }>()
  provide(endpointActionsKey, {
    admin,
    create(done, suggestion) {
      if (admin.value) editor.value = { done, suggestion, origin: document.activeElement }
    },
  })
  function closeEditor(tag?: string) {
    const current = editor.value
    editor.value = undefined
    if (tag) current?.done(tag)
    void nextTick(() => {
      if (current?.origin instanceof HTMLElement) current.origin.focus()
    })
  }
  return { admin, editor, closeEditor }
}
