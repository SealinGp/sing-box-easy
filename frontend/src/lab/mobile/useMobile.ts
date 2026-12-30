import { inject, reactive, computed, onUnmounted, type InjectionKey } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { labels, type Label } from './labels'
import { records, nodes, sessions, type Entry } from './model'
export const tabs = ['overview', 'proxies', 'connections', 'logs', 'more'] as const
export const management = ['inbounds', 'outbounds', 'subscriptions'] as const
export type Page = (typeof tabs)[number] | (typeof management)[number]
export const modes = ['normal', 'loading', 'empty', 'error', 'stopped'] as const
export function initial() {
  return {
    mode: 'normal' as (typeof modes)[number],
    failNext: false,
    tick: 0,
    items: records(),
    nodes: nodes.map((n) => ({ ...n })),
    chosen: ['HK', 'JP', 'US'],
    connections: sessions(),
    drafts: {} as Record<string, Entry>,
    english: false,
  }
}
export function createMobile() {
  const router = useRouter()
  const route = useRoute()
  const state = reactive(initial())
  state.english = route.query.lang === 'en'
  const page = computed(() => (route.params.page || 'overview') as Page)
  const panel = computed(() => route.query.panel)
  const t = (key: Label) => labels[key][state.english ? 1 : 0]
  const node = (id: string) => state.nodes.find((n) => n.id === id)!
  function title(id: string) {
    const n = node(id)
    return state.english ? n.en : n.zh
  }
  function go(p: Page, query: Record<string, string> = {}) {
    return router.push({
      path: '/lab/mobile/' + p,
      query: { ...query, lang: state.english ? 'en' : undefined },
    })
  }
  function show(name: string, details: Record<string, string> = {}) {
    return router.push({
      query: { ...route.query, ...details, panel: name },
      state: { labSheet: true },
    })
  }
  function close() {
    if (history.state?.labSheet) router.back()
    else
      void router.replace({
        query: {
          lang: route.query.lang,
          filter: page.value === 'connections' ? route.query.filter : undefined,
          group: page.value === 'connections' ? route.query.group : undefined,
        },
      })
  }
  const failures = new WeakSet<Entry>()
  function update(r: Entry) {
    if (r.progress) return
    if (state.failNext) failures.add(r)
    state.failNext = false
    r.failed = false
    r.progress = 1
  }
  const clock = setInterval(() => {
    if (state.mode === 'normal') state.tick++
    for (const r of state.items.filter((r) => r.progress)) {
      r.progress += 25
      if (r.progress >= 100) {
        r.progress = 0
        r.failed = failures.delete(r)
        if (!r.failed) r.updated = true
      }
    }
  }, 1000)
  onUnmounted(() => clearInterval(clock))
  const current = computed(() => node(state.chosen[0]!))
  const active = computed(() => state.connections.filter((r) => !r.closed))
  return { page, state, panel, t, node, title, current, go, show, close, active, update }
}
export const key: InjectionKey<ReturnType<typeof createMobile>> = Symbol()
export const useMobile = () => inject(key)!
