<script setup lang="ts">
import { MagnifyingGlassIcon, PencilSquareIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import Button from '../../shared/ui/Button.vue'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import type { useComparison } from './useComparison'
import type { Sample } from './samples'
const props = defineProps<{ full: boolean; state: ReturnType<typeof useComparison> }>()
const emit = defineEmits<{ choose: [item: Sample] }>()
const { selected, search, modules, filtered, records, dirty, mode } = props.state
</script>
<template>
  <aside
    aria-label="示例列表"
    class="min-h-0 flex-col bg-bg-secondary"
    :class="
      full
        ? 'flex flex-1'
        : 'hidden w-(--list-width) shrink-0 border-r border-border bg-bg-tertiary/40 lg:flex'
    "
  >
    <div
      class="flex shrink-0 gap-3 border-b border-border-light p-4"
      :class="
        full && mode === 'wide' ? 'flex-wrap items-center justify-between md:px-6' : 'flex-col'
      "
    >
      <h2 class="flex items-center gap-2 text-base font-semibold">
        {{ modules[selected.module] }}列表
        <span class="text-sm font-normal text-text-secondary">
          {{ filtered.length }} / {{ records.length }}
        </span>
      </h2>
      <div
        class="relative"
        :class="full ? 'w-full sm:max-w-sm' : ''"
      >
        <MagnifyingGlassIcon
          class="pointer-events-none absolute top-2.5 left-3 size-4 text-text-secondary"
        />
        <input
          aria-label="搜索示例"
          v-model="search"
          type="text"
          placeholder="搜索名称、类型或地址"
          class="h-9 w-full pr-9 pl-9 text-sm"
        />
        <TooltipTarget
          v-if="search"
          as="button"
          aria-label="清空搜索"
          text="清空搜索"
          @click="search = ''"
          class="absolute top-0 right-0 grid size-9 cursor-pointer place-items-center rounded-control text-text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
        >
          <XMarkIcon class="size-4" />
        </TooltipTarget>
      </div>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div
        v-if="!filtered.length"
        class="grid justify-items-center gap-3 px-3 py-12 text-base"
      >
        <p role="status">没有匹配的{{ modules[selected.module] }}</p>
        <Button
          variant="secondary"
          @click="search = ''"
        >
          显示全部
        </Button>
      </div>
      <button
        v-for="item of filtered"
        :key="item.id"
        class="flex w-full cursor-pointer items-center gap-3 border-b border-border-light border-l-3 py-3 text-left hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :class="[
          item.id === selected.id && !full
            ? 'border-l-primary bg-primary/10 text-primary'
            : 'border-l-transparent',
          full && mode === 'wide' ? 'px-5 md:py-5' : 'px-4',
        ]"
        :aria-current="item.id === selected.id"
        :data-item="item.id"
        @click="emit('choose', item)"
      >
        <div
          class="min-w-0 flex-1"
          :class="full && mode === 'wide' ? 'sm:grid sm:grid-cols-2 sm:items-center sm:gap-4' : ''"
        >
          <div class="flex items-center gap-2">
            <span class="truncate text-base font-semibold">{{ item.title }}</span>
            <span
              v-if="dirty.some((d) => d.id === item.id)"
              class="inline-block size-2 shrink-0 rounded-full bg-primary"
            >
              <span class="sr-only">未保存</span>
            </span>
          </div>
          <p
            class="truncate text-sm text-text-secondary"
            :class="full && mode === 'wide' ? 'mt-1 sm:mt-0' : 'mt-1'"
          >
            {{ item.detail }}
          </p>
        </div>
        <span
          class="rounded-control border border-border px-1.5 py-0.5 text-xs font-medium text-text-secondary"
        >
          {{ item.type }}
        </span>
        <PencilSquareIcon
          v-if="full"
          class="ml-4 size-5 text-primary md:ml-20"
          aria-hidden="true"
        />
      </button>
    </div>
  </aside>
</template>
