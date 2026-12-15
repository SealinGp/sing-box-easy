import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useWorkspaceActive, useWorkspaceDirty } from '../../../shared/ui/workspaceContext'
import { attachmentIssue, tagIssue } from '../policyHandoff'
import type { ManagedSnapshot, ManagedPolicy } from '../client'

interface Request {
  tag: string
  id?: string
}

export function usePolicyLinks(options: {
  load: () => Promise<ManagedSnapshot | undefined>
  occupied: () => boolean
  edit: (p: ManagedPolicy) => void
  begin: (tag: string, p?: ManagedPolicy) => void
}) {
  const route = useRoute()
  const router = useRouter()
  const active = useWorkspaceActive()
  const { t } = useI18n()
  const queue = ref<Request[]>([])
  const pending = computed(() => queue.value[0])
  const issue = ref('')
  const reading = ref(false)
  useWorkspaceDirty(() => queue.value.length > 0)
  function dismiss() {
    queue.value.shift()
    issue.value = ''
  }

  async function resume() {
    const request = pending.value
    if (!request || options.occupied() || reading.value || !active.value) return
    reading.value = true
    issue.value = ''
    try {
      const snap = await options.load()
      if (!snap || !active.value || options.occupied() || request !== pending.value) {
        if (!snap) issue.value = t('managed.guide.failed')
        return
      }
      const { tag, id } = request
      const original = id ? snap.policies.find((p) => p.id === id) : undefined
      const why =
        tagIssue(tag, snap) ||
        (id && !original ? 'missing' : original ? attachmentIssue(original, tag) : '')
      if (why) {
        issue.value = t('managed.guide.' + why)
        return
      }
      dismiss()
      options.begin(tag, original)
    } finally {
      reading.value = false
    }
  }

  let initialized = false
  async function visit() {
    if (!active.value) return
    const initial = !initialized
    initialized = true
    const { rule_set: tag, policy: id, ...other } = route.query
    if (
      !route.path.includes('/dns/') &&
      typeof tag === 'string' &&
      tag &&
      (id === undefined || typeof id === 'string')
    ) {
      if (!queue.value.some((q) => q.tag === tag && q.id === id)) queue.value.push({ tag, id })
      if (router.currentRoute.value.fullPath === route.fullPath) {
        await router.replace({ path: route.path, query: other, hash: route.hash })
      }
      return
    }
    if (pending.value) {
      if (!issue.value) await resume()
      return
    }
    if (!initial && !id) return
    if (options.occupied() || reading.value) return
    reading.value = true
    try {
      const snapshot = await options.load()
      if (!id || !active.value || options.occupied() || route.query.policy !== id) return
      const linked = snapshot?.policies.find((p) => p.id === id)
      if (!linked) return
      reading.value = false
      if (linked.status === 'synced' || linked.status === 'missing_dependency') options.edit(linked)
      await nextTick()
      const row = document.querySelector<HTMLElement>(
        '[data-policy-id="' + CSS.escape(linked.id) + '"]',
      )
      row?.scrollIntoView({ block: 'start' })
      if (linked.status === 'modified' || linked.status === 'missing')
        row?.querySelector<HTMLElement>('[data-review-policy]')?.click()
    } finally {
      reading.value = false
      if (pending.value) void resume()
    }
  }
  watch([active, () => route.fullPath], visit, { immediate: true, flush: 'post' })
  watch(
    [options.occupied, pending],
    () => {
      if (!issue.value) void resume()
    },
    { flush: 'post' },
  )
  return { pending, issue, reading, resume, dismiss }
}
