<script setup lang="ts" generic="T extends object">
import {
  computed,
  inject,
  nextTick,
  onBeforeUnmount,
  provide,
  reactive,
  ref,
  useId,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowUturnLeftIcon,
  XMarkIcon,
  CodeBracketIcon,
  ArrowRightIcon,
  ClipboardDocumentIcon,
} from '@heroicons/vue/24/outline'
import { writeTextToClipboard } from '../../clipboard'
import SaveFeedback from '../SaveFeedback.vue'
import Button from '../Button.vue'
import TooltipTarget from '../TooltipTarget.vue'
import { useWorkspaceActive, useWorkspaceDirty } from '../workspaceContext'
import { useOverlayAnchor } from '../useOverlayAnchor'
import { editorHostKey, editorIssuesKey } from './editorContext'
import EditorNavigator from './EditorNavigator.vue'
import { previewJSON, type EditorRecord } from './records'
import { useEditorSessions } from './useEditorSessions'
import { useEditorMotion } from './useEditorMotion'

const props = defineProps<{
  visible: boolean
  header: string
  activeId?: string
  items?: EditorRecord[]
  create?: () => void
  busy?: boolean
  invalid?: boolean
  preview?: unknown
  project?: (value: T) => object
  track?: (value: T) => object
  error?: string
}>()
const emit = defineEmits<{ 'update:visible': [boolean]; reset: [] }>()
const draft = defineModel<T>('draft', { required: true })
const { t } = useI18n()
const titleId = useId()
const token = Symbol()
const workspace = inject(editorHostKey, null)
const active = useWorkspaceActive()
const findTrigger = useOverlayAnchor()
const issues = reactive(new Set<symbol>())
provide(editorIssuesKey, issues)
const invalid = computed(() => !!props.invalid || issues.size > 0)
const {
  current,
  navigation,
  generation,
  dirty,
  changes,
  pending,
  marked,
  remember,
  reset,
  stale,
  preview,
} = useEditorSessions(props, draft)
useWorkspaceDirty(() => pending.value || (props.visible && invalid.value))
const { panel, shade, present, compact } = useEditorMotion(computed(() => props.visible))
const root = ref<HTMLElement>()
const body = ref<HTMLElement>()
const title = ref<HTMLElement>()
const views = ['form', 'changes', 'json'] as const
const view = ref<(typeof views)[number]>('form')
const json = computed(() => previewJSON(props.preview ?? preview.value))
const copied = ref('')
const locked = computed(() => !!props.busy || invalid.value)
let trigger: HTMLElement | null = null
let finishLeave: (() => void) | undefined

function release() {
  if (workspace?.editor.value === token) workspace.editor.value = undefined
}
watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      trigger = findTrigger()
      if (workspace) workspace.editor.value = token
    } else {
      release()
      nextTick(() => {
        if (active.value && !props.visible && trigger?.isConnected)
          trigger.focus({ preventScroll: true })
      })
    }
  },
  { immediate: true },
)
onBeforeUnmount(release)
// Freeze the outgoing slot DOM while its owner resets the model on close.
function leave(_el: Element, done: () => void) {
  finishLeave = done
}
watch([present, () => props.visible], ([shown, visible]) => {
  if (!shown || visible) {
    finishLeave?.()
    finishLeave = undefined
  }
})
watch(generation, async () => {
  view.value = 'form'
  await nextTick()
  if (!props.visible || !active.value) return
  title.value?.focus({ preventScroll: true })
  root.value
    ?.querySelector<HTMLElement>('[aria-current=true]')
    ?.scrollIntoView({ block: 'nearest' })
})
// Keep the editing position while inspecting the diff or the technical view.
const positions = new Map<string, number>()
watch([view, generation], ([next, id], [previous, lastId]) => {
  copied.value = ''
  if (id !== lastId) positions.clear()
  else positions.set(previous, body.value?.scrollTop ?? 0)
  void nextTick(() => {
    if (body.value && generation.value === id && view.value === next)
      body.value.scrollTop = positions.get(next) ?? 0
  })
})
const form = ref<HTMLElement>()
const canLocate = ref(false)
function firstError() {
  return form.value?.querySelector<HTMLElement>(
    'input[aria-invalid="true"],textarea[aria-invalid="true"],[role="combobox"][aria-invalid="true"]',
  )
}
function checkErrors() {
  canLocate.value = !!firstError()
}
// Slot fields can report validation asynchronously without updating this shell.
watch(
  form,
  (element, _, onCleanup) => {
    checkErrors()
    if (!element) return
    const observer = new MutationObserver(checkErrors)
    observer.observe(element, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-invalid'],
    })
    onCleanup(() => observer.disconnect())
  },
  { flush: 'post' },
)
async function locateError() {
  view.value = 'form'
  await nextTick()
  const field = firstError()
  field?.scrollIntoView({ block: 'center' })
  field?.focus({ preventScroll: true })
}

function choose(item?: EditorRecord) {
  if (locked.value || item?.id === props.activeId) return
  remember()
  if (item) item.select()
  else props.create?.()
}
function collapse() {
  if (locked.value) return
  remember()
  emit('update:visible', false)
}
function escape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || !active.value || !props.visible) return
  if (event.target instanceof HTMLSelectElement) return
  if (root.value?.querySelector('[aria-expanded="true"][role=combobox]')) return
  event.stopPropagation()
  collapse()
}
function guardSubmit(event: Event) {
  if (!locked.value && !stale.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
function revert() {
  reset()
  emit('reset')
}
async function copy() {
  try {
    await writeTextToClipboard(json.value)
    copied.value = t('editor.copied')
  } catch {
    copied.value = t('editor.copyFailed')
  }
}
</script>

<template>
  <Teleport
    v-if="present && (!workspace || workspace.host.value)"
    :to="workspace?.host.value ?? 'body'"
  >
    <div
      ref="root"
      data-split-editor
      :class="[workspace ? 'absolute' : 'fixed', compact ? 'flex-col' : 'flex-row']"
      class="inset-0 z-30 flex min-h-0 min-w-0 overflow-hidden text-text-primary"
      :inert="!visible"
      :aria-busy="busy"
      @keydown.esc="escape"
    >
      <div
        ref="shade"
        v-if="navigation?.length"
        class="flex min-h-0 shrink-0 flex-col bg-bg-secondary"
      >
        <EditorNavigator
          :items="navigation"
          :active-id="activeId"
          :has-create="!!create"
          :disabled="locked"
          :compact="compact"
          :marked="marked"
          @choose="choose"
        />
      </div>
      <section
        ref="panel"
        :aria-labelledby="titleId"
        class="@container/editor flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-bg-secondary"
      >
        <Transition
          :css="false"
          @leave="leave"
        >
          <div
            v-if="visible"
            class="flex min-h-0 flex-1 flex-col"
          >
            <header
              class="flex shrink-0 flex-wrap items-center gap-3 border-b border-border-light px-4 py-3 @2xl/editor:px-6"
            >
              <div class="min-w-0 flex-1">
                <h2
                  :id="titleId"
                  ref="title"
                  tabindex="-1"
                  class="flex items-center gap-2 text-lg font-semibold outline-none @2xl/editor:text-xl"
                >
                  <span class="truncate">{{ header }}</span>
                  <span
                    v-if="current?.type"
                    class="max-w-44 truncate rounded-control bg-primary/10 px-2 py-0.5 text-sm font-medium text-primary"
                  >
                    {{ current.type }}
                  </span>
                </h2>
                <p
                  v-if="current && !compact"
                  class="mt-1 truncate text-sm text-text-secondary"
                >
                  {{ current.title }}
                </p>
              </div>
              <div
                role="group"
                :aria-label="t('editor.view')"
                class="order-last flex w-full gap-1 rounded-control bg-bg-tertiary p-1 @2xl/editor:order-none @2xl/editor:w-auto"
              >
                <button
                  v-for="key in views"
                  :key="key"
                  type="button"
                  :aria-pressed="view === key"
                  :disabled="busy"
                  :data-editor-tab="key"
                  class="flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-control px-3 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary"
                  :class="
                    view === key
                      ? 'bg-bg-secondary text-primary shadow-sm'
                      : 'text-text-secondary hover:text-text-primary'
                  "
                  @click="view = key"
                >
                  <CodeBracketIcon
                    v-if="key === 'json'"
                    class="size-4"
                    aria-hidden="true"
                  />
                  {{ t('editor.' + key) }}
                  <span
                    v-if="key === 'changes' && changes.length"
                    class="font-mono text-primary"
                  >
                    {{ changes.length }}
                  </span>
                </button>
              </div>
              <TooltipTarget
                as="button"
                type="button"
                :disabled="locked"
                :text="t('editor.collapse')"
                :aria-label="t('editor.collapse')"
                class="grid size-10 shrink-0 cursor-pointer place-items-center rounded-control text-text-secondary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
                @click="collapse"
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
              class="panel-form-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 @2xl/editor:px-6"
            >
              <div
                :key="generation"
                v-show="view === 'form'"
                :inert="busy || stale"
                @submit.capture="guardSubmit"
                ref="form"
              >
                <slot />
              </div>
              <template v-if="view !== 'form'">
                <Button
                  v-if="invalid"
                  variant="secondary"
                  @click="view = 'form'"
                >
                  {{ t('editor.correct') }}
                </Button>
                <template v-else>
                  <div
                    class="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-text-secondary"
                  >
                    {{ t('editor.preview') }}
                    <Button
                      v-if="view === 'json'"
                      variant="secondary"
                      @click="copy"
                    >
                      <ClipboardDocumentIcon
                        class="size-4"
                        aria-hidden="true"
                      />
                      {{ copied || t('editor.copy') }}
                    </Button>
                  </div>
                  <pre
                    v-if="view === 'json'"
                    class="rounded-surface bg-bg-tertiary/60 p-4 font-mono text-base leading-relaxed whitespace-pre-wrap break-all"
                    >{{ json }}</pre
                  >
                  <p
                    v-else-if="!changes.length"
                    class="py-12 text-center text-text-secondary"
                  >
                    {{ t('editor.clean') }}
                  </p>
                  <div
                    v-else
                    class="divide-y divide-border-light"
                  >
                    <div
                      v-for="change in changes"
                      :key="change.key"
                      class="grid items-center gap-3 py-4 text-base break-all @2xl/editor:grid-cols-[10rem_minmax(0,1fr)_auto_minmax(0,1fr)]"
                    >
                      <code>{{ change.key }}</code>
                      <span class="text-text-secondary line-through">
                        {{ change.before ?? '—' }}
                      </span>
                      <ArrowRightIcon
                        class="size-4 rotate-90 @2xl/editor:rotate-0"
                        aria-hidden="true"
                      />
                      <span class="text-success">{{ change.after ?? '—' }}</span>
                    </div>
                  </div>
                </template>
              </template>
            </div>
            <footer
              class="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] @2xl/editor:px-6"
            >
              <div
                v-if="stale || invalid || error || canLocate"
                class="flex max-h-[20dvh] w-full items-start gap-2 overflow-auto"
              >
                <SaveFeedback :error="stale ? t('editor.stale') : error || t('editor.correct')" />
                <Button
                  v-if="canLocate && !stale"
                  :disabled="busy"
                  variant="ghost"
                  size="sm"
                  @click="locateError"
                >
                  {{ t('managed.editing.locate') }}
                </Button>
              </div>
              <span
                role="status"
                class="mr-auto text-sm text-text-secondary"
              >
                {{
                  busy ? t('managed.editing.busy') : dirty ? t('editor.dirty') : t('editor.clean')
                }}
              </span>
              <Button
                v-if="(dirty || invalid) && !stale"
                variant="ghost"
                :disabled="busy"
                @click="revert"
              >
                <ArrowUturnLeftIcon class="size-4" />
                {{ t('editor.reset') }}
              </Button>
              <div
                class="flex min-w-0 flex-wrap justify-end gap-2"
                :inert="busy"
                @click.capture="view = 'form'"
              >
                <slot
                  name="footer"
                  :blocked="invalid || stale"
                />
              </div>
            </footer>
          </div>
        </Transition>
      </section>
    </div>
  </Teleport>
</template>
