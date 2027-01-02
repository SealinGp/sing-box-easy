<script setup lang="ts">
import TooltipTarget from '../../../shared/ui/TooltipTarget.vue'
import { useProxyContext } from '../context'
import { MagnifyingGlassIcon, LockClosedIcon } from '@heroicons/vue/24/outline'
import { displayName } from '../../../shared/outboundName'
import { latencyTier, TIER_BADGE } from './proxyGroups'
import type { RuntimeGroup, RuntimeMember } from '../model'

const { nodeHistory: ProxyNodeHistory } = useProxyContext()

defineProps<{
  group: RuntimeGroup
  member: RuntimeMember
  testing: boolean
  switchingTo: string
  focusedNode?: string
  selectionOnly?: boolean
  inspectable?: boolean
}>()
const emit = defineEmits<{
  select: [name: string]
  inspect: [name: string]
  testNode: [name: string]
}>()
</script>

<template>
  <TooltipTarget
    :as="group.switchable ? 'button' : 'div'"
    :type="group.switchable ? 'button' : undefined"
    :aria-pressed="group.switchable ? member.name === group.now : undefined"
    :disabled="group.switchable ? switchingTo !== '' : undefined"
    :aria-description="group.switchable ? undefined : $t('proxies.hintAutomatic')"
    class="proxy-member flex min-w-0 flex-col gap-1 rounded-control border px-2.5 py-2 text-left transition-colors"
    :class="[
      member.name === focusedNode ? 'focus-target' : '',
      member.name === group.now
        ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30'
        : 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40',
      group.switchable
        ? 'cursor-pointer hover:border-primary-500 disabled:cursor-wait'
        : 'cursor-default border-dashed',
      // A lighter wash of the SELECTED look, so hovering previews the
      // result of the click. Not on the current node (clicking it does
      // nothing) and not while a switch is already in flight.
      group.switchable && member.name !== group.now
        ? 'enabled:hover:bg-primary-50/70 dark:enabled:hover:bg-primary-900/20'
        : '',
      switchingTo === member.name ? 'animate-pulse' : '',
    ]"
    @click="group.switchable && member.name !== group.now && emit('select', member.name)"
  >
    <span class="member-main flex min-w-0 items-center gap-1.5">
      <TooltipTarget
        as="span"
        class="member-label min-w-0 flex-1 truncate text-xs font-medium"
        :class="
          group.switchable || member.name === group.now
            ? 'text-gray-900 dark:text-gray-100'
            : 'text-gray-600 dark:text-gray-400'
        "
        :text="member.name"
      >
        {{ displayName(member.name) }}
      </TooltipTarget>
      <ProxyNodeHistory
        v-if="!member.group && !selectionOnly"
        :name="member.name"
        :history="member.history"
      />
      <TooltipTarget
        v-else-if="inspectable"
        as="span"
        role="button"
        tabindex="0"
        :text="$t('connections.details.openProxyGroup', { name: member.name })"
        :aria-label="$t('connections.details.openProxyGroup', { name: member.name })"
        class="inline-flex h-8 w-8 max-md:size-11 shrink-0 items-center justify-center rounded-control text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-500"
        @click.stop="emit('inspect', member.name)"
        @keydown.enter.stop.prevent="emit('inspect', member.name)"
        @keydown.space.stop.prevent="emit('inspect', member.name)"
      >
        <MagnifyingGlassIcon
          class="h-3.5 w-3.5"
          aria-hidden="true"
        />
      </TooltipTarget>
    </span>
    <span
      class="member-details flex items-center justify-between gap-1.5 text-[11px] text-gray-500 dark:text-gray-400"
    >
      <span class="member-protocol flex min-w-0 items-center gap-1">
        <TooltipTarget
          v-if="!group.switchable"
          as="span"
          tabindex="0"
          :text="$t('proxies.hintAutomatic')"
          :aria-label="$t('proxies.hintAutomatic')"
          class="inline-flex h-8 w-8 max-md:size-11 shrink-0 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-primary-500"
        >
          <LockClosedIcon
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
        </TooltipTarget>
        <span class="truncate">{{ member.type || $t('proxies.notRunning') }}</span>
      </span>
      <!--
                The badge tests THIS node. A span with a button role, not a
                <button>: in a selector the card around it already is one, and
                a button inside a button is invalid markup whose click the
                parser hands to the outer one. It stops its own click and keys
                so testing a node never also switches to it.
              -->
      <TooltipTarget
        v-if="!selectionOnly"
        as="span"
        role="button"
        tabindex="0"
        class="lat-badge max-md:inline-flex max-md:items-center max-md:justify-center max-md:min-h-10 inline-block min-w-[46px] flex-none rounded-full px-[7px] py-px text-center text-[11px] font-semibold tabular-nums lat-button cursor-pointer transition-[box-shadow,filter] duration-[var(--motion-feedback)] ease-[var(--motion-continuous)] [&:hover:not(:disabled):not([aria-disabled=true])]:shadow-[0_0_0_1.5px_currentColor] focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 disabled:cursor-wait aria-disabled:cursor-wait"
        :class="[TIER_BADGE[latencyTier(member.delay)], { 'animate-pulse': testing }]"
        :aria-disabled="testing"
        :aria-label="$t('proxies.testNode', { node: displayName(member.name) })"
        :text="$t('proxies.testNode', { node: displayName(member.name) })"
        @click.stop="!testing && emit('testNode', member.name)"
        @keydown.enter.stop.prevent="!testing && emit('testNode', member.name)"
        @keydown.space.stop.prevent="!testing && emit('testNode', member.name)"
      >
        {{
          testing
            ? $t('proxies.testing')
            : member.delay > 0
              ? $t('proxies.ms', { n: member.delay })
              : $t('proxies.noResult')
        }}
      </TooltipTarget>
    </span>
  </TooltipTarget>
</template>
