<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue'
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  ArrowsRightLeftIcon,
  ClipboardDocumentListIcon,
  FunnelIcon,
  GlobeAltIcon,
  ListBulletIcon,
  RssIcon,
  ServerStackIcon,
  ViewColumnsIcon,
  WindowIcon,
  BeakerIcon,
} from '@heroicons/vue/24/outline'
import { useEditorMotion } from '../../shared/ui/editor/useEditorMotion'
import { useComparison, layouts, type Layout } from './useComparison'
import type { Module, Sample } from './samples'
import DraftEditor from './DraftEditor.vue'
import MeasuredForms from './MeasuredForms.vue'
import RecordList from './RecordList.vue'

const icons = {
  outbound: ArrowUpRightIcon,
  inbound: ArrowDownLeftIcon,
  server: ServerStackIcon,
  route: ArrowsRightLeftIcon,
  dns: GlobeAltIcon,
  ruleset: ListBulletIcon,
  subscription: RssIcon,
  node: FunnelIcon,
}
const layoutIcons = { split: ViewColumnsIcon, wide: WindowIcon, audit: ClipboardDocumentListIcon }
const state = useComparison()
const { selected, modules, dirty, mode, open, records, select, switchModule, search } = state
const { panel, shade, present, compact } = useEditorMotion(open, mode, '(width < 64rem)')
function changeLayout(key: Layout) {
  mode.value = key
  open.value = true
}
function choose(item: Sample) {
  const focusEditor = !open.value || mode.value === 'wide'
  select(item)
  if (focusEditor)
    nextTick(() => document.getElementById('editor-title')?.focus({ preventScroll: true }))
}
function goTo(key: Module) {
  changeLayout('split')
  switchModule(key)
  nextTick(() => document.getElementById('editor-title')?.focus({ preventScroll: true }))
}
function chooseModule(event: Event) {
  switchModule((event.target as HTMLSelectElement).value as Module)
}
function chooseRecord(event: Event) {
  const id = (event.target as HTMLSelectElement).value
  const item = records.value.find((s) => s.id === id)
  if (item) choose(item)
}
function close() {
  open.value = false
  search.value = ''
  nextTick(() =>
    document.querySelector<HTMLButtonElement>('[data-item][aria-current="true"]')?.focus(),
  )
}
function onEscape(event: KeyboardEvent) {
  if (
    event.key !== 'Escape' ||
    !open.value ||
    mode.value === 'audit' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.target instanceof HTMLSelectElement
  )
    return
  if (event.target instanceof HTMLInputElement && event.target.closest('aside')) return
  close()
}
onMounted(() => window.addEventListener('keydown', onEscape))
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape))
</script>
<template>
  <div class="flex h-dvh flex-col overflow-hidden bg-bg-primary text-text-primary">
    <header class="shrink-0 border-b border-border bg-bg-secondary">
      <div
        class="mx-auto grid w-full max-w-[114rem] grid-cols-2 items-center gap-2 px-4 py-2 md:grid-cols-[1fr_auto_1fr] md:px-6 md:py-3 xl:px-10"
      >
        <div class="flex items-center gap-2 text-base font-semibold md:text-lg">
          <img
            src="/logo.svg"
            class="size-6 md:size-8"
            alt=""
          />
          编辑器对比
        </div>
        <nav
          aria-label="切换对比方案"
          class="order-last col-span-full flex gap-1 rounded-control bg-bg-tertiary p-1 md:order-none md:col-span-1"
        >
          <button
            v-for="(label, key) in layouts"
            :key="key"
            type="button"
            class="flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-control px-1 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary md:gap-2 md:px-5 md:text-base"
            :class="
              mode === key
                ? 'bg-primary text-on-primary shadow-sm'
                : 'text-text-secondary hover:text-text-primary'
            "
            :data-mode="key"
            :aria-pressed="mode === key"
            @click="changeLayout(key)"
          >
            <component
              :is="layoutIcons[key]"
              class="size-4"
              aria-hidden="true"
            />
            {{ label }}
          </button>
        </nav>
        <div class="flex items-center justify-end gap-1.5 text-xs text-text-secondary md:text-sm">
          <BeakerIcon
            class="size-4"
            aria-hidden="true"
          />
          模拟数据 · 不写入配置
        </div>
      </div>
    </header>

    <main
      class="mx-auto flex min-h-0 w-full max-w-[114rem] flex-1 flex-col md:px-6 md:pb-5 [@media(max-height:780px)]:pb-2 xl:px-10"
    >
      <MeasuredForms
        v-if="mode === 'audit'"
        @go="goTo"
      />
      <template v-else>
        <div class="hidden shrink-0 items-center justify-between gap-4 py-2.5 lg:flex">
          <nav
            aria-label="表单类型"
            class="flex items-center gap-1 xl:gap-2"
          >
            <button
              v-for="(label, key) in modules"
              :key="key"
              type="button"
              class="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-control px-2 text-base font-medium whitespace-nowrap hover:bg-bg-secondary focus-visible:outline-2 focus-visible:outline-primary xl:px-3"
              :class="
                selected.module === key
                  ? 'bg-bg-secondary text-primary shadow-sm'
                  : 'text-text-secondary'
              "
              :data-module="key"
              :aria-pressed="selected.module === key"
              @click="switchModule(key)"
            >
              <component
                :is="icons[key]"
                class="size-4"
                aria-hidden="true"
              />
              {{ label }}
              <span
                v-if="dirty.some((s) => s.module === key)"
                class="size-1.5 rounded-full bg-primary"
              >
                <span class="sr-only">有未保存项</span>
              </span>
            </button>
          </nav>
          <p
            v-if="mode === 'split'"
            class="hidden text-sm text-text-secondary xl:block"
          >
            切换方案和对象均保留草稿
          </p>
          <select
            v-else-if="open"
            :value="selected.id"
            aria-label="切换编辑对象"
            @change="chooseRecord"
            class="h-9 w-44 xl:w-60 cursor-pointer px-2 text-base"
          >
            <option
              v-for="item of records"
              :key="item.id"
              :value="item.id"
            >
              {{ item.title }}{{ dirty.some((d) => d.id === item.id) ? ' · 未保存' : '' }}
            </option>
          </select>
        </div>
        <div class="flex shrink-0 gap-2 px-4 py-2 md:px-0 lg:hidden">
          <select
            aria-label="表单类型"
            :value="selected.module"
            class="h-10 w-32 cursor-pointer px-2 text-base"
            @change="chooseModule"
          >
            <option
              v-for="(label, key) in modules"
              :key="key"
              :value="key"
            >
              {{ label }}
            </option>
          </select>
          <select
            v-if="open"
            :value="selected.id"
            aria-label="切换编辑对象"
            @change="chooseRecord"
            class="h-10 min-w-0 flex-1 cursor-pointer px-2 text-base"
          >
            <option
              v-for="item of records"
              :key="item.id"
              :value="item.id"
            >
              {{ item.title }}{{ dirty.some((d) => d.id === item.id) ? ' · 未保存' : '' }}
            </option>
          </select>
        </div>

        <div
          class="relative flex min-h-0 flex-1 overflow-hidden border-border bg-bg-secondary [--list-width:0rem] lg:[--list-width:16rem] xl:[--list-width:18rem] 2xl:[--list-width:20rem] md:rounded-surface md:border md:shadow-sm"
        >
          <RecordList
            :state="state"
            :full="mode === 'wide' || compact || !open"
            :inert="(mode === 'wide' || compact) && open"
            @choose="choose"
          />
          <div
            v-if="present"
            data-editor-layer
            :inert="!open"
            class="absolute inset-0 flex min-h-0 min-w-0 justify-center"
            :class="
              mode === 'wide'
                ? 'lg:px-6 lg:py-4 [@media(max-height:810px)]:lg:py-1'
                : 'left-(--list-width)'
            "
          >
            <div
              v-if="mode === 'wide' || compact"
              ref="shade"
              data-editor-shade
              aria-hidden="true"
              class="absolute inset-0 bg-black/35"
              @click="close"
            />
            <div
              ref="panel"
              data-editor-surface
              class="relative h-full w-full min-w-0 overflow-hidden max-lg:shadow-xl"
              :class="
                mode === 'wide'
                  ? 'max-w-[78rem] lg:rounded-surface lg:border lg:border-border lg:shadow-xl'
                  : ''
              "
            >
              <DraftEditor
                :state="state"
                @close="close"
              />
            </div>
          </div>
        </div>
      </template>
    </main>
  </div>
</template>
