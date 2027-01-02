<script setup lang="ts">
import { useWorkspaceActive } from '../../shared/ui/workspaceContext'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import ProxyAutoSelection from './internal/ProxyAutoSelection.vue'
import ProxyMemberCard from './internal/ProxyMemberCard.vue'
import { useProxyContext } from './context'
/**
 * One group of the running sing-box: its current node, and its members either
 * as a strip of latency blocks (collapsed) or as cards (expanded).
 *
 * The header is the toggle — there is no separate chevron button. A whole row
 * is a bigger target than an icon, and the two controls in it stop their own
 * clicks (a member's own latency badge does the same one level down: it tests
 * that one node, and never switches to it): the latency badge, which IS the test button (the number it shows is
 * the thing a test refreshes, so a second button beside it said the same thing
 * twice), and the magnifier, which widens in place into a search over this
 * card's members and becomes its close button while it is open.
 *
 * BOTH bodies are always rendered and the card animates between them with the
 * `grid-template-rows: 0fr → 1fr` technique. `v-if` would swap them in one
 * frame, and animating `height` needs a measured pixel value that is wrong the
 * moment the grid reflows to another column count.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  AdjustmentsHorizontalIcon,
  LockClosedIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import { FOCUS_PAGES, focusLink } from '../../shared/focusTarget'
import { displayName } from '../../shared/outboundName'
import {
  type MemberSort,
  latencyTier,
  stripFitsOneLine,
  tierShares,
  TIER_BADGE,
  TIER_BLOCK,
} from './internal/proxyGroups'
import type { RuntimeGroup, RuntimeMember } from './model'

import { useQualitySwitchMotion } from './internal/useQualitySwitchMotion'

const { nodeOrigin: ProxyNodeOrigin } = useProxyContext()

const props = defineProps<{
  group: RuntimeGroup
  /** Already filtered and sorted by the page. */
  members: RuntimeMember[]
  memberSort?: MemberSort
  open: boolean
  testing: boolean
  /** Names of single nodes with a latency test in flight. */
  testingNodes: ReadonlySet<string>
  /** Name of the member being switched to, '' when idle. */
  switchingTo: string
  /** True when the node-rules engine generates this group. */
  managed?: boolean
  configured?: boolean
  focusedNode?: string
  inspectable?: boolean
  selectionOnly?: boolean
  hideHeader?: boolean
}>()

const emit = defineEmits<{
  (e: 'automaticChanged'): void
  (e: 'toggle'): void
  (e: 'test'): void
  (e: 'testNode', name: string): void
  (e: 'select', name: string): void
  (e: 'inspect', name: string): void
}>()

const { t, locale } = useI18n()

const groupTier = computed(() => latencyTier(props.group.delay))

/**
 * Per-card member search, on top of whatever the page-level search left.
 *
 * Local to the card on purpose: the page search answers "which group has this
 * node", this answers "where in THIS 94-node group is it" without hiding the
 * other groups the operator is comparing against.
 */
const searching = ref(false)
const query = ref('')
const active = useWorkspaceActive()
watch([() => props.focusedNode, active], ([name, visible]) => {
  if (visible && name && props.group.members.some((member) => member.name === name))
    query.value = ''
})
const memberGrid = ref<HTMLElement>()
const searchInput = ref<HTMLInputElement | null>(null)

const orderedMembers = useQualitySwitchMotion(memberGrid, props)
const shownMembers = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (needle === '') return orderedMembers.value
  // The whole tag, not just the display name, so a fingerprint finds its node.
  return orderedMembers.value.filter((member) => member.name.toLowerCase().includes(needle))
})

/**
 * Collapsed preview: blocks while they fit on one line, otherwise one bar.
 *
 * A block per member is the better picture — each one is a node, hoverable by
 * name — but only while it stays a single row. Past that the card wraps into
 * a slab several rows tall, towering over its neighbours and saying nothing a
 * proportion would not. So the strip's width is measured, and a group too
 * large for it is drawn as one bar split by latency tier instead.
 */
const strip = ref<HTMLElement | null>(null)
const stripWidth = ref(0)
let stripObserver: ResizeObserver | null = null

onMounted(() => {
  const el = strip.value
  if (!el) return
  // contentRect excludes the padding, which is what the blocks have to fit in.
  stripObserver = new ResizeObserver((entries) => {
    stripWidth.value = entries[0]?.contentRect.width ?? 0
  })
  stripObserver.observe(el)
})
onBeforeUnmount(() => stripObserver?.disconnect())

const asBlocks = computed(() => stripFitsOneLine(shownMembers.value.length, stripWidth.value))
const shares = computed(() => tierShares(shownMembers.value))
const sharesSummary = computed(() =>
  shares.value
    .map((share) =>
      t('proxies.tierCount', { tier: t(`proxies.tier.${share.tier}`), n: share.count }),
    )
    .join(' · '),
)

const openSearch = async () => {
  searching.value = true
  // Results belong in the member cards; a search into a collapsed card would
  // only recolour a strip of anonymous blocks.
  if (!props.open) emit('toggle')
  await nextTick()
  // preventScroll: the field is already where the pointer is; focusing it must
  // not also nudge the page.
  searchInput.value?.focus({ preventScroll: true })
}

const closeSearch = () => {
  searching.value = false
  query.value = ''
}

const testNode = (name: string) => {
  if (!props.testing && !props.testingNodes.has(name)) emit('testNode', name)
}

const toggleSearch = () => (searching.value ? closeSearch() : void openSearch())
</script>

<template>
  <article
    class="proxy-group min-w-0 rounded-surface border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
    :class="{ 'is-open': open }"
  >
    <div
      class="proxy-heading group/head flex cursor-pointer select-none flex-wrap items-center gap-x-2.5 gap-y-1 rounded-surface px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
      :role="hideHeader ? undefined : 'button'"
      :tabindex="hideHeader ? undefined : 0"
      :aria-expanded="hideHeader ? undefined : open"
      :class="hideHeader ? 'cursor-default px-2! py-1!' : ''"
      @click="!hideHeader && emit('toggle')"
      @keydown.enter.self.prevent="!hideHeader && emit('toggle')"
      @keydown.space.self.prevent="!hideHeader && emit('toggle')"
    >
      <span
        v-if="!hideHeader"
        class="max-md:break-all text-sm font-semibold text-gray-900 group-hover/head:text-primary-700 dark:text-gray-100 dark:group-hover/head:text-primary-300"
      >
        {{ group.name }}
      </span>
      <span
        class="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400"
      >
        {{ group.type }} · {{ group.members.length }}
      </span>
      <span
        v-if="!group.switchable"
        class="inline-flex items-center gap-1 rounded-pill bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600 dark:bg-gray-700 dark:text-gray-300"
      >
        <LockClosedIcon
          class="h-3 w-3"
          aria-hidden="true"
        />
        {{ $t('proxies.automaticSelection') }}
      </span>
      <!--
        Where this group comes from. It stops its own click like the other
        controls in the header — the row is the expand toggle.
      -->
      <RouterLink
        v-if="managed || configured"
        :to="focusLink(managed ? FOCUS_PAGES.nodeRules : FOCUS_PAGES.outbounds, group.name)"
        :title="$t(managed ? 'proxies.fromNodeRulesHint' : 'nav.viewOutbounds')"
        class="inline-flex items-center gap-1 max-md:min-h-9 max-md:text-xs rounded-pill bg-primary-100 px-2 py-0.5 text-[10px] font-semibold text-primary-700 hover:bg-primary-200 dark:bg-primary-950/40 dark:text-primary-300 dark:hover:bg-primary-900/60"
        @click.stop
        @keydown.enter.stop
        @keydown.space.stop
      >
        <AdjustmentsHorizontalIcon class="h-3 w-3" />
        <span>{{ $t(managed ? 'proxies.fromNodeRules' : 'nav.outboundConfig') }}</span>
      </RouterLink>
      <span
        v-if="group.auto_selection?.previous && group.auto_selection?.last_switched"
        role="status"
        class="w-full break-words text-xs text-primary-600 dark:text-primary-400"
      >
        <i18n-t
          keypath="proxies.auto.transition"
          tag="span"
          scope="global"
        >
          <template #from><ProxyNodeOrigin :name="group.auto_selection.previous" /></template>
          <template #to>
            <ProxyNodeOrigin :name="group.auto_selection.last_switch_to || ''" />
          </template>
        </i18n-t>
        · {{ new Date(group.auto_selection.last_switched).toLocaleTimeString() }}
      </span>
      <span
        class="proxy-tools ml-auto flex max-w-full items-center gap-1.5 max-md:flex-wrap max-md:justify-end"
      >
        <ProxyAutoSelection
          v-if="group.switchable && !selectionOnly"
          :group="group"
          @updated="emit('automaticChanged')"
        />
        <!--
          The search opens WHERE IT WAS ASKED FOR. The control is anchored on
          its right edge, so the field grows LEFTWARDS out of the button and the
          button itself never moves: the magnifier that was clicked turns, in
          place, into the × that undoes it. One spot opens the search and the
          same spot closes it — the pointer does not have to travel to dismiss
          what it just opened.
        -->
        <span
          class="group-search group/search inline-flex max-md:h-11 h-6 items-center rounded-lg border border-transparent transition-colors duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] [&.is-open]:border-border-dark [&.is-open]:bg-bg-primary/60 [&.is-open:focus-within]:border-primary"
          :class="{ 'is-open': searching }"
          @click.stop
        >
          <input
            ref="searchInput"
            v-model="query"
            @input="memberGrid?.scrollTo({ top: 0 })"
            type="text"
            autocomplete="off"
            :tabindex="searching ? 0 : -1"
            :placeholder="$t('proxies.searchInGroupPlaceholder')"
            :aria-label="$t('proxies.searchInGroup', { group: group.name })"
            class="group-search-input w-0 min-w-0 border-0! bg-transparent! shadow-none! p-0 text-[12px] text-text-primary outline-none opacity-0 transition-[width,opacity,padding] duration-[var(--motion-panel),var(--motion-feedback),var(--motion-panel)] ease-[var(--motion-continuous)] group-[.is-open]/search:w-[136px] group-[.is-open]/search:pl-2 group-[.is-open]/search:opacity-100 motion-reduce:transition-none"
            @keydown.esc.stop.prevent="closeSearch"
            @keydown.enter.stop
            @keydown.space.stop
          />
          <TooltipTarget
            as="button"
            type="button"
            class="group-search-toggle relative inline-flex max-md:size-11 h-[22px] w-6 flex-none items-center justify-center rounded-[7px] text-text-secondary transition-colors duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] hover:text-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-1"
            :aria-expanded="searching"
            :aria-label="
              searching
                ? $t('proxies.closeSearch')
                : $t('proxies.searchInGroup', { group: group.name })
            "
            :text="
              searching
                ? $t('proxies.closeSearch')
                : $t('proxies.searchInGroup', { group: group.name })
            "
            @click="toggleSearch"
          >
            <MagnifyingGlassIcon
              class="group-search-glyph absolute transition-[opacity,transform] duration-[var(--motion-feedback),var(--motion-panel)] ease-[var(--motion-continuous)] motion-reduce:transition-none glyph-search group-[.is-open]/search:opacity-0 group-[.is-open]/search:rotate-90 group-[.is-open]/search:scale-60 h-3.5 w-3.5"
            />
            <XMarkIcon
              class="group-search-glyph absolute transition-[opacity,transform] duration-[var(--motion-feedback),var(--motion-panel)] ease-[var(--motion-continuous)] motion-reduce:transition-none glyph-close opacity-0 -rotate-90 scale-60 group-[.is-open]/search:opacity-100 group-[.is-open]/search:rotate-0 group-[.is-open]/search:scale-100 h-3.5 w-3.5"
            />
          </TooltipTarget>
        </span>
        <TooltipTarget
          v-if="!selectionOnly"
          as="button"
          type="button"
          class="lat-badge max-md:min-h-10 inline-block min-w-[46px] flex-none rounded-full px-[7px] py-px text-center text-[11px] font-semibold tabular-nums lat-button cursor-pointer transition-[box-shadow,filter] duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] [&:hover:not(:disabled):not([aria-disabled=true])]:shadow-[0_0_0_1.5px_currentColor] focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:cursor-wait aria-disabled:cursor-wait"
          :class="[TIER_BADGE[groupTier], { 'animate-pulse': testing }]"
          :disabled="testing"
          :aria-label="$t('proxies.testGroup', { group: group.name })"
          :text="$t('proxies.testGroup', { group: group.name })"
          @click.stop="emit('test')"
        >
          {{
            testing
              ? $t('proxies.testing')
              : group.delay > 0
                ? $t('proxies.ms', { n: group.delay })
                : $t('proxies.noResult')
          }}
        </TooltipTarget>
      </span>
      <span
        v-if="!hideHeader"
        class="proxy-current flex min-w-0 basis-full items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"
      >
        {{ $t('proxies.current') }}
        <TooltipTarget
          as="span"
          class="truncate text-gray-900 dark:text-gray-100"
          :text="group.now"
        >
          {{ group.now ? displayName(group.now) : $t('proxies.noneSelected') }}
        </TooltipTarget>
      </span>
    </div>

    <!--
      Collapsed: one block per member while they fit on a line; one bar split
      by latency tier when they do not. Never both, and never a wrapped slab.
    -->
    <div
      class="fold grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-[var(--motion-panel),var(--motion-feedback)] ease-[var(--motion-continuous)] [&>div]:min-h-0 [&>div]:overflow-hidden [.proxy-group.bulk-layout_&]:transition-none motion-reduce:transition-none fold-strip [.proxy-group:not(.is-open)_&]:grid-rows-[1fr] [.proxy-group:not(.is-open)_&]:opacity-100"
      :inert="open"
    >
      <div>
        <div
          ref="strip"
          class="mx-3 mb-3 flex h-[15px] items-center gap-1 pt-0.5"
        >
          <span
            v-if="testing"
            class="text-xs text-text-secondary"
          >
            {{ $t('proxies.testing') }}
          </span>
          <TooltipTarget
            as="div"
            v-else-if="!asBlocks"
            class="tier-bar flex h-2 flex-1 gap-0.5 overflow-hidden rounded-full [&>span]:min-w-1.5 [&>span]:basis-0 [&>span]:shrink"
            role="img"
            :aria-label="sharesSummary"
            :text="sharesSummary"
          >
            <TooltipTarget
              as="span"
              v-for="share in shares"
              :key="share.tier"
              :class="TIER_BLOCK[share.tier]"
              :style="{ flexGrow: share.count }"
              :text="
                $t('proxies.tierCount', { tier: $t(`proxies.tier.${share.tier}`), n: share.count })
              "
            />
          </TooltipTarget>
          <template v-else>
            <TooltipTarget
              as="i"
              v-for="member in shownMembers"
              :key="member.name"
              class="h-[11px] w-[11px] flex-none rounded-[3px]"
              :class="[
                TIER_BLOCK[latencyTier(member.delay)],
                member.name === group.now
                  ? 'outline outline-2 outline-offset-1 outline-primary-500'
                  : '',
              ]"
              :text="`${displayName(member.name)} · ${member.delay > 0 ? $t('proxies.ms', { n: member.delay }) : $t('proxies.noResult')}`"
            />
          </template>
          <span
            v-if="shownMembers.length === 0"
            class="text-xs text-gray-400"
          >
            {{ query ? $t('proxies.noMatchInGroup') : $t('proxies.emptyGroup') }}
          </span>
        </div>
      </div>
    </div>

    <!--
      Expanded: member cards. Buttons only where a click does something.

      Automatic members use dashed outlines and a persistent lock, while
      their latency badges remain independent, available test controls.
    -->
    <div
      class="fold grid grid-rows-[0fr] opacity-0 transition-[grid-template-rows,opacity] duration-[var(--motion-panel),var(--motion-feedback)] ease-[var(--motion-continuous)] [&>div]:min-h-0 [&>div]:overflow-hidden [.proxy-group.bulk-layout_&]:transition-none motion-reduce:transition-none fold-nodes [.proxy-group.is-open_&]:grid-rows-[1fr] [.proxy-group.is-open_&]:opacity-100"
      :inert="!open"
    >
      <div>
        <div
          ref="memberGrid"
          v-memo="[
            shownMembers,
            testing,
            testingNodes,
            switchingTo,
            group.now,
            focusedNode,
            group.switchable,
            locale,
            inspectable,
            selectionOnly,
          ]"
          class="mobile-proxy-members group-scroll max-h-80 overflow-y-auto overscroll-contain [contain:layout_paint] pb-0.5 [&>*]:[content-visibility:auto] [&>*]:[contain-intrinsic-block-size:auto_68px] [&>*]:[min-block-size:86px] [content-visibility:hidden] [contain-intrinsic-block-size:auto_320px] transition-[content-visibility] duration-[var(--motion-panel)] transition-discrete [.proxy-group.is-open_&]:[content-visibility:visible] [.proxy-group.bulk-layout_&]:transition-none motion-reduce:transition-none quiet-scrollbar mb-3 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5 px-3 pt-0.5"
        >
          <ProxyMemberCard
            v-for="member in shownMembers"
            :key="member.name"
            :data-member="member.name"
            :class="{ 'relative z-10': group.auto_selection?.enabled && member.name === group.now }"
            :group="group"
            :member="member"
            :testing="testing || testingNodes.has(member.name)"
            :switching-to="switchingTo"
            :focused-node="focusedNode"
            :inspectable="inspectable"
            :selection-only="selectionOnly"
            @select="emit('select', $event)"
            @inspect="emit('inspect', $event)"
            @test-node="testNode"
          />
          <span
            v-if="shownMembers.length === 0"
            class="col-span-full py-2 text-xs text-gray-400"
          >
            {{ query ? $t('proxies.noMatchInGroup') : $t('proxies.emptyGroup') }}
          </span>
        </div>
      </div>
    </div>
  </article>
</template>
