<template>
  <Dialog
    ref="dialog"
    unstyled
    :visible="visible"
    :modal="modal && workspaceActive"
    :close-on-escape="closeOnEscape && workspaceActive"
    @update:visible="(value) => emit('update:visible', value)"
    :draggable="draggable"
    :pt="theme"
    :ptOptions="{ mergeProps: ptViewMerge }"
  >
    <template
      v-for="(_, slotName) in $slots"
      #[slotName]="slotProps"
    >
      <slot
        :name="slotName"
        v-bind="slotProps ?? {}"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch, nextTick, useAttrs } from 'vue'
import { useWorkspaceActive, useWorkspaceDraft } from '../composables/workspaceContext'
import { twMerge } from 'tailwind-merge'
import Dialog, { type DialogPassThroughOptions, type DialogProps } from 'primevue/dialog'
import { ptViewMerge } from './utils'
import { dialogMotion, useInterfaceMotion } from '../composables/useInterfaceMotion'

interface Props extends /* @vue-ignore */ DialogProps {
  compactHeader?: boolean
  draggable?: boolean
  draft?: unknown
  visible?: boolean
  modal?: boolean
  closeOnEscape?: boolean
}
// Not draggable unless a caller asks. PrimeVue defaults `draggable` to true and
// starts the drag on any mousedown in the header, so selecting the title (or
// anything else up there) to copy it moved the whole dialog instead. Declared
// here rather than passed through, so the default is ours, not PrimeVue's.
const props = withDefaults(defineProps<Props>(), {
  draggable: false,
  visible: false,
  modal: false,
  closeOnEscape: true,
})
const emit = defineEmits<{ 'update:visible': [value: boolean] }>()
const workspaceActive = useWorkspaceActive()
const dialog = ref<
  InstanceType<typeof Dialog> & { unbindDocumentState(): void; enableDocumentSettings(): void }
>()
watch(
  workspaceActive,
  async (active) => {
    if (!props.visible) return
    if (!active) dialog.value?.unbindDocumentState()
    else {
      await nextTick()
      dialog.value?.enableDocumentSettings()
    }
  },
  { flush: 'sync' },
)
useWorkspaceDraft(
  () => props.draft,
  () => props.visible && props.draft !== undefined,
)

// A caller's `class` is a FALLTHROUGH ATTRIBUTE, not a pt entry, so it never
// reaches `ptViewMerge`/`twMerge` — PrimeVue concatenates it onto the root
// after the theme string. Two `max-w-*` utilities then sit on one element and
// the STYLESHEET's order decides, not the attribute's: `max-w-lg` (512px) won
// every override, so `max-w-3xl`/`max-w-5xl`/`max-w-4xl` callers all rendered
// at 512px. In the config version history that clipped the row actions off the
// list and collapsed the side-by-side diff's right-hand pane to nothing.
// Merging the fallthrough class into the root pt HERE puts both widths through
// `twMerge`, which resolves the conflict by intent (last one wins) instead of
// by stylesheet order. The attribute is still appended afterwards by Vue, but
// it is then a duplicate of the value already chosen rather than a rival.
const attrs = useAttrs()
const interfaceMotion = useInterfaceMotion()

const ROOT_BASE = `liquid-glass-float flex flex-col w-full max-w-lg max-h-[90vh] rounded-surface
    transform transition-all duration-200`

// Static PT theme — plain const so we don't pay for unnecessary reactivity.
const baseTheme: DialogPassThroughOptions = {
  mask: `fixed top-0 left-0 w-full h-full flex items-center justify-center
        bg-black/45 dark:bg-black/65 backdrop-blur-sm
        transition-all duration-200`,
  // Compact density pass: header / content / footer were all `px-6 py-4`.
  // This is the only dialog implementation in the app — components/Modal.vue
  // used to wrap it with `:show-header="false"` and hand-roll its own header
  // and footer inside `content`, which meant half the app's dialogs never saw
  // the header/footer rules below. Its call sites now render this directly.
  header: `flex items-center justify-between px-4 py-3
        border-b border-border`,
  title: `text-lg font-semibold text-gray-900 dark:text-gray-100`,
  headerActions: `flex items-center gap-2`,
  pcCloseButton: {
    root: {
      'aria-label': 'Close',
      class: `flex items-center justify-center w-8 h-8 rounded-control
                text-gray-500 dark:text-gray-400
                hover:bg-black/5 dark:hover:bg-white/10
                hover:text-gray-700 dark:hover:text-gray-200
                transition-colors duration-200
                focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900`,
    },
    icon: `w-5 h-5`,
  },
  content: `px-4 py-3 overflow-y-auto flex-1
        text-gray-900 dark:text-gray-100`,
  footer: `flex flex-wrap items-center justify-end gap-2 px-4 py-3
        border-t border-border`,
  transition: {
    enterFromClass: 'opacity-0 scale-95',
    enterActiveClass: 'transition-all duration-200 ease-out',
    enterToClass: 'opacity-100 scale-100',
    leaveFromClass: 'opacity-100 scale-100',
    leaveActiveClass: 'transition-all duration-150 ease-in',
    leaveToClass: 'opacity-0 scale-95',
  },
}

// `liquid-glass-float` supplies the fill, hairline border, and elevation, so the
// dialog matches every other floating surface instead of the flat
// bg-white/bg-gray-800 pair it used to hard-code.
const theme = computed<DialogPassThroughOptions>(() => ({
  ...baseTheme,
  root: {
    class: twMerge(
      ROOT_BASE,
      props.compactHeader &&
        '[&_[data-pc-section=header]]:px-3 [&_[data-pc-section=header]]:py-1 [&_[data-pc-section=title]]:text-sm [&_[data-pc-section=headeractions]_button]:size-7 [&_[data-pc-section=headeractions]_button]:text-sm [&_[data-pc-section=headeractions]_button_svg]:size-[1em]',
      attrs.class as string | undefined,
    ),
    inert: !workspaceActive.value,
  },
  mask: { class: baseTheme.mask, style: workspaceActive.value ? undefined : { display: 'none' } },
  transition: interfaceMotion ? dialogMotion : baseTheme.transition,
}))
</script>
