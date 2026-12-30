<script setup lang="ts">
import { ref, computed, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ChevronDownIcon,
  CheckCircleIcon,
  InformationCircleIcon,
  BoltIcon,
} from '@heroicons/vue/24/outline'
import { groups } from './model'
import Sheet from './Sheet.vue'
import Search from './Search.vue'
import { useMobile } from './useMobile'
const { t, state, node, title, panel, show, close } = useMobile()
const route = useRoute()
const open = ref(groups.map((_, index) => index === 0))
const query = ref('')
const search = computed(() => query.value.trim().toLowerCase())
const sorted = ref(false)
const searchOpen = ref<boolean[]>([])
watch(search, (value, old) => {
  if (value && !old) searchOpen.value = groups.map(() => true)
})
const expanded = computed(() => (search.value ? searchOpen.value : open.value))
const testing = ref<string[]>([])
const tested = ref(false)
const timeouts = computed(() => state.nodes.filter((n) => !n.ms).length)
const selection = computed(() => {
  if (panel.value !== 'node') return null
  const id = route.query.node
  const index = Number(route.query.nodeGroup)
  if (typeof id !== 'string' || !groups[index]?.options.includes(id)) return null
  return { id, index, node: node(id) }
})
const list = computed(() =>
  groups.map((g) =>
    g.options
      .filter((id) =>
        [id, title(id), node(id).server, node(id).type]
          .join(' ')
          .toLowerCase()
          .includes(search.value),
      )
      .sort((a, b) => (sorted.value ? (node(a).ms || Infinity) - (node(b).ms || Infinity) : 0)),
  ),
)
function inspect(id: string, i: number) {
  void show('node', { node: id, nodeGroup: String(i) })
}
function pick(id: string, i: number) {
  if (!node(id).ms || testing.value.includes(id)) return
  state.chosen[i] = id
  if (panel.value === 'node') close()
}
let timer: number
function test(id?: string) {
  if (testing.value.length) return
  testing.value = id ? [id] : state.nodes.map((n) => n.id)
  timer = window.setTimeout(() => {
    for (const target of testing.value) {
      const n = node(target)
      if (n.ms) n.ms = Math.max(10, n.ms + (state.tick % 2 ? 3 : -2))
      else if (id) n.ms = 173
    }
    if (!id) tested.value = true
    testing.value = []
  }, 1100)
}

function latencyClass(ms: number) {
  if (!ms) return 'text-danger'
  return ms > 100 ? 'text-warning' : 'text-success'
}

onUnmounted(() => clearTimeout(timer))
</script>
<template>
  <div class="space-y-3">
    <div class="flex items-center gap-3">
      <Search v-model="query" />
      <button
        class="min-h-11 shrink-0 text-sm text-primary"
        :aria-pressed="sorted"
        :class="{ 'font-bold underline': sorted }"
        @click="sorted = !sorted"
      >
        {{ t('sort') }}
      </button>
      <button
        class="flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-primary px-3 text-sm text-on-primary"
        :disabled="testing.length > 0"
        @click="test()"
      >
        <BoltIcon class="size-4" />
        {{ t(testing.length ? 'testing' : 'test') }}
      </button>
    </div>
    <p
      v-if="tested"
      class="px-1 text-sm text-text-secondary"
      role="status"
    >
      {{ t('probeResults') }} · {{ state.nodes.length - timeouts }} {{ t('healthy') }}
      <span
        v-if="timeouts"
        class="text-danger"
      >
        · {{ timeouts }} {{ t('timeout') }}
      </span>
    </p>
    <p
      v-if="!list.some((l) => l.length)"
      class="py-12 text-center"
    >
      {{ t('unavailable') }}
    </p>
    <template
      v-for="(g, i) in groups"
      :key="g.name"
    >
      <section
        v-if="list[i]?.length"
        class="rounded-2xl bg-bg-secondary"
      >
        <button
          class="flex min-h-16 w-full items-center gap-2 px-4"
          :aria-expanded="expanded[i]"
          @click="expanded[i] = !expanded[i]"
        >
          <strong class="text-lg">{{ g.name }}</strong>
          <span class="text-sm text-text-secondary">{{ list[i]?.length }}</span>
          <span class="ml-auto truncate font-medium text-primary">
            {{ title(state.chosen[i]!) }}
          </span>
          <ChevronDownIcon
            class="size-5"
            :class="{ 'rotate-180': expanded[i] }"
          />
        </button>
        <div
          v-if="expanded[i]"
          class="px-2 pb-2"
        >
          <div
            v-for="id in list[i]"
            :key="id"
            class="flex items-center rounded-xl"
            :class="{ 'bg-primary/10': state.chosen[i] === id }"
          >
            <button
              class="flex min-h-16 min-w-0 flex-1 items-center gap-3 pl-2 text-left"
              :aria-pressed="state.chosen[i] === id"
              :disabled="!node(id).ms || testing.includes(id)"
              @click="pick(id, i)"
            >
              <span
                class="grid size-10 shrink-0 place-items-center rounded-xl bg-bg-primary font-bold text-primary"
              >
                {{ id }}
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1 font-semibold">
                  <span class="truncate">{{ title(id) }}</span>
                  <CheckCircleIcon
                    v-if="state.chosen[i] === id"
                    class="size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                </span>
                <span class="text-xs text-text-secondary">{{ node(id).type }}</span>
              </span>
              <span
                class="shrink-0 text-sm font-medium"
                :class="latencyClass(node(id).ms)"
              >
                {{ testing.includes(id) ? '…' : node(id).ms ? node(id).ms + ' ms' : t('timeout') }}
              </span>
            </button>
            <button
              class="grid size-11 shrink-0 place-items-center text-text-secondary"
              :aria-label="title(id) + ' ' + t('detail')"
              :title="t('detail')"
              @click="inspect(id, i)"
            >
              <InformationCircleIcon class="size-5" />
            </button>
          </div>
        </div>
      </section>
    </template>
    <Sheet
      v-if="selection"
      :title="title(selection.id)"
    >
      <dl class="divide-y divide-border-light text-sm">
        <div class="flex min-h-11 items-center justify-between gap-2">
          <dt class="text-text-secondary">{{ t('server') }}</dt>
          <dd>{{ selection.node.server }}</dd>
        </div>
        <div class="flex min-h-11 items-center justify-between gap-2">
          <dt class="text-text-secondary">{{ t('type') }}</dt>
          <dd>{{ selection.node.type }}</dd>
        </div>
        <div class="flex min-h-11 items-center justify-between gap-2">
          <dt class="text-text-secondary">{{ t('latency') }}</dt>
          <dd
            role="status"
            :class="latencyClass(selection.node.ms)"
          >
            {{
              testing.includes(selection.id)
                ? t('testing')
                : selection.node.ms
                  ? `${selection.node.ms} ms`
                  : t('timeout')
            }}
          </dd>
        </div>
      </dl>
      <div class="mt-4 grid grid-cols-2 gap-2">
        <button
          class="min-h-12 rounded-xl bg-bg-tertiary px-2 text-primary"
          :disabled="testing.length > 0"
          @click="test(selection.id)"
        >
          {{ t(selection.node.ms ? 'test' : 'retry') }}
        </button>
        <button
          class="min-h-12 rounded-xl bg-primary px-2 text-on-primary"
          :disabled="
            !selection.node.ms ||
            testing.includes(selection.id) ||
            state.chosen[selection.index] === selection.id
          "
          @click="pick(selection.id, selection.index)"
        >
          {{ t(state.chosen[selection.index] === selection.id ? 'picked' : 'switch') }}
        </button>
      </div>
    </Sheet>
  </div>
</template>
