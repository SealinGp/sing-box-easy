import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useFocusTarget } from '../../../shared/ui/useFocusTarget'
import { useWorkspaceActive } from '../../../shared/ui/workspaceContext'
import { locateProxy } from './proxyGroups'
import type { RuntimeProxies } from '../model'

/**
 * Which cards are expanded, remembered per browser.
 *
 * `null` means "never chosen": selectors open (they are the ones with something
 * to click) and automatic groups closed. Once the operator touches any card the
 * explicit set takes over, so a card they closed does not reopen on reload.
 */
const OPEN_KEY = 'sbe-proxies-open'
const readOpen = (): Set<string> | null => {
  try {
    const raw = localStorage.getItem(OPEN_KEY)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : null
  } catch {
    return null
  }
}

export function useProxyGroupExpansion(
  view: Readonly<Ref<RuntimeProxies | null>>,
  scope: () => HTMLElement | null,
) {
  const openSet = ref<Set<string> | null>(readOpen())

  // A link from a connection's exit chain lands on one card (`?focus=`). That
  // card opens regardless of what was remembered: arriving at a collapsed strip
  // of latency blocks would answer "which group?" and nothing else.
  const { focus, isFocused } = useFocusTarget(() => view.value !== null, scope)
  const target = computed(() => locateProxy(view.value?.groups ?? [], focus.value))
  const focusIsGroup = computed(() => target.value.group)
  const focusUnavailable = computed(() =>
    Boolean(focus.value && view.value && !focusIsGroup.value && !target.value.parents.size),
  )

  const revealFocus = ref(true)
  watch([focus, useWorkspaceActive()], () => {
    revealFocus.value = true
  })
  const isOpen = (name: string, switchable: boolean) =>
    (revealFocus.value && (isFocused(name) || target.value.parents.has(name))) ||
    (openSet.value ? openSet.value.has(name) : switchable)

  const currentOpen = (): Set<string> =>
    new Set(
      (view.value?.groups ?? [])
        .filter((group) => isOpen(group.name, group.switchable))
        .map((group) => group.name),
    )

  watch(openSet, (value) => {
    if (!value) return
    try {
      localStorage.setItem(OPEN_KEY, JSON.stringify([...value]))
    } catch {
      // Private mode or a full quota: the page works, it just forgets.
    }
  })

  const toggle = (name: string) => {
    const next = currentOpen()
    if (next.has(name)) next.delete(name)
    else next.add(name)
    revealFocus.value = false
    openSet.value = next
  }

  const allOpen = computed(() => {
    const groups = view.value?.groups ?? []
    return groups.length > 0 && groups.every((group) => isOpen(group.name, group.switchable))
  })

  // A bulk view change should not animate the height of every long column.
  const bulkLayout = ref(false)
  let bulkFrame = 0
  onBeforeUnmount(() => cancelAnimationFrame(bulkFrame))
  const toggleAll = async () => {
    cancelAnimationFrame(bulkFrame)
    bulkLayout.value = true
    openSet.value = allOpen.value
      ? new Set()
      : new Set((view.value?.groups ?? []).map((group) => group.name))
    revealFocus.value = false
    await nextTick()
    bulkFrame = requestAnimationFrame(() => {
      bulkFrame = requestAnimationFrame(() => {
        bulkLayout.value = false
      })
    })
  }

  return {
    focus,
    isFocused,
    focusIsGroup,
    focusUnavailable,
    isOpen,
    toggle,
    allOpen,
    bulkLayout,
    toggleAll,
  }
}
