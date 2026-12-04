import {
  computed,
  getCurrentInstance,
  inject,
  onBeforeUnmount,
  ref,
  watch,
  type InjectionKey,
  type Ref,
} from 'vue'

export interface WorkspaceContext {
  active: Readonly<Ref<boolean>>
  setDirty(key: symbol, value: boolean): void
  removeDraft(key: symbol): void
}
export const workspaceKey: InjectionKey<WorkspaceContext> = Symbol('workspace')
export function useWorkspaceActive() {
  return inject(workspaceKey, null)?.active ?? ref(true)
}
/** Drafts live in memory only; tab metadata never contains form values. */
export function useWorkspaceDirty(value: () => boolean) {
  const workspace = inject(workspaceKey, null)
  const key = Symbol('draft')
  if (!workspace) return
  watch(value, (dirty) => workspace.setDirty(key, dirty), { immediate: true, flush: 'sync' })
  onBeforeUnmount(() => workspace.removeDraft(key))
}

/** Compare only the editable data, from when this form is ready until it closes. */
export function useWorkspaceDraft(read: () => unknown, session: () => string | boolean) {
  const signature = computed(() => JSON.stringify(read()))
  const baseline = ref<string>()
  watch(
    session,
    (key) => {
      baseline.value = key === false ? undefined : signature.value
    },
    { immediate: true },
  )

  const dirty = computed(() => baseline.value !== undefined && baseline.value !== signature.value)
  if (getCurrentInstance()) useWorkspaceDirty(() => dirty.value)
  function accept(submitted: string | undefined) {
    baseline.value = submitted
  }
  return { signature, dirty, accept }
}
