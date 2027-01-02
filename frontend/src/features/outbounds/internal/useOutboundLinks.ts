import { computed, watch, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFocusTarget } from '../../../shared/ui/useFocusTarget'
import { useWorkspaceActive } from '../../../shared/ui/workspaceContext'
import { focusFromQuery } from '../../../shared/focusTarget'
import { useOutboundsStore } from '../store'
import { sourceFor } from './outboundSources'

export function useOutboundLinks(
  subscriptionId: (tag: string) => string,
  query: Ref<string>,
  editing: Ref<boolean>,
  add: () => void,
) {
  const route = useRoute()
  const router = useRouter()
  const active = useWorkspaceActive()
  const store = useOutboundsStore()
  const category = ref('')
  const managed = computed(() => new Set(store.managedTags))
  const classify = (tag: string) => sourceFor(tag, managed.value, subscriptionId)
  const { isFocused, focus } = useFocusTarget(
    () => !store.loading && store.outbounds.length > 0 && !editing.value,
  )
  const subscription = computed(() => focusFromQuery(route.query.subscription))
  const source = computed(() =>
    subscription.value && !focus.value ? 'subscription:' + subscription.value : category.value,
  )
  function change(value: string) {
    const { subscription, action, focus, ...rest } = route.query
    const specific = value.startsWith('subscription:')
    category.value = specific ? '' : value
    if (specific) rest.subscription = value.slice('subscription:'.length)
    void router.replace({ path: route.path, query: rest })
  }
  watch(
    active,
    (on) => {
      if (on && !editing.value) void store.fetchOutbounds().catch(() => undefined)
    },
    { immediate: true },
  )
  watch(
    [subscription, focus, () => route.query.action, active],
    ([id, tag, action, on]) => {
      if (!on) return
      if (tag || id || action === 'add') {
        query.value = ''
        category.value = ''
      }
      if (action === 'add') {
        if (!editing.value) add()
        change('')
      }
    },
    { immediate: true },
  )
  return { source, classify, isFocused, change }
}
