<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  AdjustmentsHorizontalIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClipboardDocumentIcon,
  CodeBracketIcon,
  ExclamationCircleIcon,
  LockClosedIcon,
  ShieldCheckIcon,
  XMarkIcon,
  ArrowUturnLeftIcon,
  BoltIcon,
  FunnelIcon,
  SignalIcon,
  ServerIcon,
  ArrowDownTrayIcon,
} from '@heroicons/vue/24/outline'
import Button from '../../shared/ui/Button.vue'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import { writeTextToClipboard } from '../../shared/clipboard'
import FieldSwitch from '../../shared/ui/FieldSwitch.vue'
import FormFields from './FormFields.vue'
import type { useComparison, View } from './useComparison'

const props = defineProps<{ state: ReturnType<typeof useComparison> }>()
const emit = defineEmits<{ close: [] }>()
const {
  modules,
  selected,
  view,
  draft,
  issues,
  fields,
  flow,
  json,
  changes,
  edit,
  discard,
  save,
  saved,
} = props.state
const tabs: { key: View; label: string }[] = [
  { key: 'fields', label: '表单' },
  { key: 'changes', label: '变更' },
  { key: 'code', label: 'JSON' },
]
const body = ref<HTMLElement>()
const copyMessage = ref('')
const groups = computed(() =>
  selected.value.sections.map((group, i) => {
    const isRule = ['route', 'dns'].includes(selected.value.module)
    const icon = isRule
      ? i
        ? BoltIcon
        : FunnelIcon
      : !i
        ? ServerIcon
        : {
            outbound: ShieldCheckIcon,
            inbound: LockClosedIcon,
            server: ShieldCheckIcon,
            subscription: SignalIcon,
            ruleset: ArrowDownTrayIcon,
            node: FunnelIcon,
            route: BoltIcon,
            dns: BoltIcon,
          }[selected.value.module]
    const visible = group.fields.filter((f) => fields.value.has(f.key))
    const toggle = visible.find((field) => field.key === 'tls.enabled' || field.key === 'auth')
    return {
      ...group,
      toggle,
      icon,
      regular: visible.filter((f) => !f.advanced && f !== toggle),
      advanced: visible.filter((f) => f.advanced),
    }
  }),
)
watch([selected, view], () => {
  if (body.value) body.value.scrollTop = 0
  copyMessage.value = ''
})
watch(json, () => {
  copyMessage.value = ''
})
function focusField(key: string) {
  view.value = 'fields'
  nextTick(() => {
    const target = document.getElementById(key)
    const group = target?.closest('details')
    if (group) group.open = true
    target?.focus()
  })
}
async function copy() {
  try {
    await writeTextToClipboard(json.value)
    copyMessage.value = '已复制'
  } catch {
    copyMessage.value = '请选中文本复制'
  }
}
</script>
<template>
  <section
    class="@container/editor flex h-full min-h-0 min-w-0 flex-col bg-bg-secondary text-text-primary"
    aria-labelledby="editor-title"
  >
    <header
      class="flex shrink-0 flex-wrap items-center gap-3 border-b border-border-light px-4 py-3 @2xl/editor:px-7 [@media(min-height:860px)]:py-4 [@media(max-height:780px)]:py-2"
    >
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <div class="min-w-0">
          <h1
            id="editor-title"
            tabindex="-1"
            class="flex min-w-0 items-center gap-2 font-semibold"
          >
            <span class="shrink-0 text-lg @2xl/editor:text-xl">
              编辑{{ modules[selected.module] }}
            </span>
            <span
              class="max-w-40 truncate rounded-control bg-primary/10 px-2 py-0.5 text-sm font-medium text-primary"
            >
              {{ selected.type }}
            </span>
          </h1>
          <p class="mt-1 hidden items-center gap-1.5 text-sm text-text-secondary lg:flex">
            <span class="truncate">{{ selected.title }}</span>
          </p>
        </div>
      </div>
      <div
        role="group"
        aria-label="编辑视图"
        class="order-last flex w-full items-center gap-1 rounded-control bg-bg-tertiary p-1 @2xl/editor:order-none @2xl/editor:w-auto"
      >
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          :aria-pressed="view === tab.key"
          :class="
            view === tab.key
              ? 'bg-bg-secondary text-primary shadow-sm'
              : 'text-text-secondary hover:text-text-primary'
          "
          class="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-control px-3 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary"
          @click="view = tab.key"
        >
          <CodeBracketIcon
            v-if="tab.key === 'code'"
            class="size-4"
            aria-hidden="true"
          />
          {{ tab.label }}
          <span
            v-if="tab.key === 'changes' && changes.length"
            class="font-mono text-primary"
          >
            {{ changes.length }}
          </span>
        </button>
      </div>
      <TooltipTarget
        as="button"
        type="button"
        text="收起并保留草稿"
        aria-label="收起并保留草稿"
        @click="emit('close')"
        class="grid size-9 shrink-0 cursor-pointer place-items-center rounded-control text-text-secondary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary"
      >
        <XMarkIcon
          class="size-5"
          aria-hidden="true"
        />
      </TooltipTarget>
    </header>

    <div
      ref="body"
      data-editor-body
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 @2xl/editor:px-7 [@media(min-height:860px)]:py-5 [@media(max-height:780px)]:py-2"
    >
      <template v-if="view === 'fields'">
        <div class="grid min-w-0 gap-6 @min-[44rem]/editor:grid-cols-2 @min-[44rem]/editor:gap-0">
          <section
            v-for="(group, i) in groups"
            :key="selected.id + group.title"
            class="min-w-0"
            :class="
              i
                ? 'border-t border-border-light pt-5 @min-[44rem]/editor:border-t-0 @min-[44rem]/editor:border-l @min-[44rem]/editor:pt-0 @min-[44rem]/editor:pl-7'
                : '@min-[44rem]/editor:pr-7'
            "
          >
            <div class="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
              <h2 class="flex items-center gap-2 text-lg font-semibold">
                <component
                  :is="group.icon"
                  class="size-5 text-primary"
                  aria-hidden="true"
                />
                {{ group.title }}
              </h2>
              <FieldSwitch
                v-if="group.toggle"
                :field="group.toggle"
                :enabled="!!draft[group.toggle.key]"
                @edit="edit"
              />
            </div>
            <FormFields
              v-if="group.regular.length"
              :fields="group.regular"
              :draft="draft"
              :issues="issues"
              @edit="edit"
            />
            <p
              v-else-if="!group.toggle"
              class="text-base text-text-secondary"
            >
              本地文件无需下载，修改文件后重新加载即可。
            </p>
            <details
              v-if="group.advanced.length"
              class="group mt-3"
            >
              <summary
                class="flex min-h-9 w-fit cursor-pointer list-none items-center gap-2 rounded-control text-sm font-medium text-primary focus-visible:outline-2 focus-visible:outline-primary"
              >
                <ChevronDownIcon
                  class="size-4 group-open:rotate-180"
                  aria-hidden="true"
                />
                更多选项
                <span class="sr-only">· {{ group.title }}</span>
                <span class="text-xs text-text-secondary">{{ group.advanced.length }}</span>
              </summary>
              <div class="pt-2">
                <FormFields
                  :fields="group.advanced"
                  :draft="draft"
                  :issues="issues"
                  @edit="edit"
                />
              </div>
            </details>
          </section>
        </div>
        <div
          class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border-light pt-3 text-sm"
          v-if="!issues.size"
        >
          <span class="shrink-0 text-text-secondary">
            {{ ['dns', 'route', 'node'].includes(selected.module) ? '规则效果' : '当前设置' }}
          </span>
          <template
            v-for="(part, index) in flow"
            :key="index"
          >
            <ArrowRightIcon
              v-if="index"
              class="size-4 shrink-0 text-primary"
              aria-hidden="true"
            />
            <span class="min-w-0 font-medium [overflow-wrap:anywhere]">{{ part }}</span>
          </template>
        </div>
      </template>
      <div
        v-else-if="issues.size"
        role="alert"
        class="space-y-3"
      >
        <h2 class="font-semibold">修正以下字段后再预览</h2>
        <button
          v-for="[key, message] of issues"
          :key="key"
          class="block cursor-pointer text-danger underline underline-offset-4"
          @click="focusField(key)"
        >
          {{ message }}
        </button>
      </div>
      <template v-else-if="view === 'code'">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
          <span class="text-sm text-text-secondary">
            草稿片段 · 密码与 UUID 已隐藏 · 未经核心验证
          </span>
          <Button
            variant="secondary"
            @click="copy"
          >
            <ClipboardDocumentIcon
              class="size-4"
              aria-hidden="true"
            />
            {{ copyMessage || '复制 JSON' }}
          </Button>
        </div>
        <pre
          class="rounded-surface bg-bg-tertiary/60 p-4 font-mono text-base leading-relaxed break-all whitespace-pre-wrap"
          >{{ json }}</pre
        >
      </template>
      <template v-else>
        <div
          v-if="changes.length"
          class="divide-y divide-border-light"
        >
          <div
            v-for="change of changes"
            :key="change.field.key"
            class="grid min-w-0 items-center gap-3 py-4 text-base @2xl/editor:grid-cols-[12rem_minmax(0,1fr)_auto_minmax(0,1fr)]"
          >
            <div>
              <div class="font-semibold">{{ change.field.label }}</div>
              <code class="text-xs break-all text-text-secondary">{{ change.field.key }}</code>
            </div>
            <span class="break-all text-text-secondary line-through">{{ change.from }}</span>
            <ArrowRightIcon
              class="size-4 rotate-90 text-text-secondary @2xl/editor:rotate-0"
              aria-hidden="true"
            />
            <span class="break-all font-semibold text-success">{{ change.to }}</span>
          </div>
        </div>
        <div
          v-else
          class="grid justify-items-center gap-4 py-16 text-base"
        >
          <AdjustmentsHorizontalIcon class="size-8 text-text-secondary" />
          当前草稿与示例一致
          <Button
            variant="secondary"
            @click="view = 'fields'"
          >
            返回编辑
          </Button>
        </div>
      </template>
    </div>

    <footer
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-bg-secondary px-4 py-3 @2xl/editor:px-7"
    >
      <div
        role="status"
        class="flex min-h-6 min-w-0 items-center gap-1.5 text-sm"
      >
        <button
          v-if="issues.size"
          type="button"
          class="inline-flex cursor-pointer items-center gap-1.5 text-danger underline underline-offset-4"
          @click="focusField([...issues.keys()][0]!)"
        >
          <ExclamationCircleIcon class="size-4" />
          {{ issues.size }} 项待修正
        </button>
        <span
          v-else-if="saved"
          class="flex items-center gap-1.5 text-success"
        >
          <CheckCircleIcon class="size-4" />
          已保存示例
        </span>
        <span
          v-else-if="changes.length"
          class="font-medium text-primary"
        >
          {{ changes.length }} 项未保存
        </span>
        <span
          v-else
          class="text-text-secondary"
        >
          未修改
        </span>
      </div>
      <div class="ml-auto flex items-center gap-2">
        <Button
          variant="ghost"
          class="min-h-10"
          :disabled="!changes.length && !issues.size"
          @click="discard"
        >
          <ArrowUturnLeftIcon
            class="size-4"
            aria-hidden="true"
          />
          还原
        </Button>
        <Button
          :disabled="!!issues.size || !changes.length"
          class="min-h-10"
          @click="save"
        >
          保存示例
        </Button>
      </div>
    </footer>
  </section>
</template>
