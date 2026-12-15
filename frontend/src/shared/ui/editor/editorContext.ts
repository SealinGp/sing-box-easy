import { inject, onBeforeUnmount, watch, type InjectionKey, type Ref } from 'vue'

export const editorSavedKey: InjectionKey<(object: string) => void> = Symbol('editor saved')
export function useEditorSaved() {
  return inject(editorSavedKey, () => {})
}

export const editorHostKey: InjectionKey<{
  host: Ref<HTMLElement | undefined>
  editor: Ref<symbol | undefined>
}> = Symbol('workspace editor')
export const editorIssuesKey: InjectionKey<Set<symbol>> = Symbol('uncommitted field errors')

// Some structured inputs keep incomplete text locally until it parses.
// Do not navigate away from that text or submit the last good model silently.
export function useEditorIssue(invalid: () => boolean) {
  const issues = inject(editorIssuesKey, null)
  if (!issues) return
  const key = Symbol()
  watch(
    invalid,
    (value) => {
      if (value) issues.add(key)
      else issues.delete(key)
    },
    { immediate: true, flush: 'sync' },
  )
  onBeforeUnmount(() => issues.delete(key))
}
