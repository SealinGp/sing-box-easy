<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { MagnifyingGlassIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { useListSearch } from '../useListSearch'
import Button from '../Button.vue'
import type { EditorRecord } from './records'

const props = defineProps<{
  items: EditorRecord[]
  activeId?: string
  hasCreate: boolean
  marked: (id?: string) => boolean
  compact: boolean
  disabled: boolean
}>()
const emit = defineEmits<{ choose: [item?: EditorRecord] }>()
const { t } = useI18n()
const { query, results } = useListSearch(
  () => props.items,
  (item) => [item.title, item.type, item.detail, item.id],
)
const selected = computed(() => props.items.findIndex((item) => item.id === props.activeId))
function pick(event: Event) {
  const index = Number((event.target as HTMLSelectElement).value)
  emit('choose', props.items[index])
}
</script>
<template>
  <div
    v-if="compact"
    class="shrink-0 border-b border-border-light px-4 py-2"
  >
    <select
      class="h-10 w-full min-w-0 px-3 text-base"
      :aria-label="t('editor.switch')"
      :disabled="disabled"
      :value="selected"
      @change="pick"
    >
      <option
        v-if="hasCreate"
        :value="-1"
      >
        {{ t('common.add') }}{{ marked() ? ' •' : '' }}
      </option>
      <option
        v-for="(item, index) in items"
        :key="item.id"
        :value="index"
      >
        {{ item.title }}{{ marked(item.id) ? ' •' : '' }}
      </option>
    </select>
  </div>
  <aside
    v-else
    :aria-label="t('editor.switch')"
    :inert="disabled"
    class="flex min-h-0 w-72 flex-1 flex-col border-r border-border bg-bg-tertiary/40 2xl:w-80"
  >
    <div class="space-y-2 border-b border-border-light p-4">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-semibold">
          {{ t('editor.list') }}
          <span class="text-text-secondary">{{ results.length }} / {{ items.length }}</span>
        </span>
        <Button
          v-if="hasCreate"
          size="sm"
          :variant="activeId === undefined ? 'primary' : 'secondary'"
          :aria-pressed="activeId === undefined"
          @click="emit('choose')"
        >
          <PlusIcon
            class="size-4"
            aria-hidden="true"
          />
          {{ t('common.add') }}{{ marked() ? ' •' : '' }}
        </Button>
      </div>
      <div class="relative">
        <MagnifyingGlassIcon
          class="pointer-events-none absolute top-2.5 left-3 z-10 size-4 text-text-secondary"
          aria-hidden="true"
        />
        <input
          type="search"
          v-model="query"
          class="h-9 w-full pl-9 pr-3 text-sm"
          :placeholder="t('common.search')"
          :aria-label="t('common.search')"
        />
      </div>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div
        v-if="!results.length"
        class="grid justify-items-center gap-3 p-6 text-sm"
      >
        <span role="status">{{ t('common.noMatch') }}</span>
        <Button
          v-if="query"
          variant="secondary"
          @click="query = ''"
        >
          {{ t('editor.all') }}
        </Button>
      </div>
      <button
        type="button"
        v-for="{ item } in results"
        :key="item.id"
        :aria-current="activeId === item.id"
        :data-record-id="item.id"
        class="flex w-full cursor-pointer items-center gap-2 border-b border-border-light border-l-3 px-4 py-3 text-left hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :class="
          activeId === item.id
            ? 'border-l-primary bg-primary/10 text-primary'
            : 'border-l-transparent'
        "
        @click="emit('choose', item)"
      >
        <span class="min-w-0 flex-1">
          <span class="flex items-center gap-1.5">
            <span class="truncate text-base font-semibold">{{ item.title }}</span>
            <span
              v-if="marked(item.id)"
              class="size-2 shrink-0 rounded-full bg-primary"
            >
              <span class="sr-only">{{ t('editor.dirty') }}</span>
            </span>
          </span>
          <span
            v-if="item.detail && item.detail !== item.title"
            class="mt-1 block truncate text-sm text-text-secondary"
          >
            {{ item.detail }}
          </span>
        </span>
        <span
          v-if="item.type"
          class="max-w-[38%] truncate rounded-control border border-border px-1.5 py-0.5 text-xs text-text-secondary"
        >
          {{ item.type }}
        </span>
      </button>
    </div>
  </aside>
</template>
