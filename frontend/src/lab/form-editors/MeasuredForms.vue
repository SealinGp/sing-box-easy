<script setup lang="ts">
import { ArrowRightIcon } from '@heroicons/vue/24/outline'
import type { Module } from './samples'

interface Measurement {
  key: Module
  name: string
  size: string
  visible: number
  total: number
}
const measurements: Measurement[] = [
  { key: 'outbound', name: '编辑出站', size: '768 × 385', visible: 273, total: 584 },
  { key: 'inbound', name: '编辑入站', size: '512 × 592', visible: 480, total: 893 },
  { key: 'server', name: '编辑 DNS 服务器', size: '512 × 383', visible: 271, total: 428 },
  { key: 'route', name: '编辑路由规则', size: '672 × 390', visible: 278, total: 849 },
  { key: 'ruleset', name: '编辑规则集', size: '512 × 395', visible: 283, total: 312 },
  { key: 'subscription', name: '添加订阅', size: '512 × 507', visible: 395, total: 505 },
  { key: 'node', name: '添加节点过滤器', size: '672 × 578', visible: 474, total: 474 },
]
const emit = defineEmits<{ go: [key: Module] }>()
const plans = [
  {
    count: 10,
    title: '配置编辑',
    suggestion: '常在不同对象间切换时用列表分栏。只改一条时用居中宽窗。',
    examples:
      '出站、入站、DNS 服务器、路由规则、DNS 规则、规则集、订阅、节点过滤器、节点组、DNS 并行组',
  },
  {
    count: 8,
    title: '独立任务',
    suggestion: '根据任务给足预览或结果空间，保留返回入口。',
    examples: '部署、面板下载、订阅关键词、客户端导出、DNS 验证、出站导入、质量检测、模块预设',
  },
  {
    count: 11,
    title: '短操作与确认',
    suggestion: '保留紧凑面板，让操作对象留在视野中。',
    examples: '概览卡片、GitHub 授权、账户与用户管理中的增改、删除确认、通用确认',
  },
]
</script>

<template>
  <article class="min-h-0 overflow-y-auto overscroll-contain px-4 py-5 md:px-0 lg:py-7">
    <div class="mx-auto max-w-[94rem]">
      <div class="mb-5 space-y-2">
        <h1 class="text-2xl font-semibold">大屏上，表单为什么还要滚动？</h1>
        <p class="text-base leading-relaxed text-text-secondary">
          当前面板贴着编辑按钮展开，高度受按钮上方或下方的剩余空间限制。同一个编辑按钮靠近屏幕中部时，表单可用的高度就更少。
        </p>
      </div>
      <div class="grid gap-5 lg:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]">
        <section class="min-w-0 rounded-surface border border-border bg-bg-secondary">
          <div class="flex flex-wrap items-center justify-between gap-1 p-5">
            <h2 class="text-lg font-semibold">现有页面实测</h2>
            <span class="text-sm text-text-secondary">1920 × 820 视口 · 单位 px</span>
          </div>
          <div
            class="grid grid-cols-[1fr_6rem_3rem] items-center gap-2 bg-bg-tertiary/60 px-4 py-3 text-xs text-text-secondary sm:grid-cols-[1fr_7rem_1.2fr_5rem] sm:px-5 sm:text-sm"
          >
            <span>表单</span>
            <span class="hidden sm:block">面板宽 × 高</span>
            <span>可见 / 内容高度</span>
            <span class="text-right">可见率</span>
          </div>
          <button
            v-for="row of measurements"
            :key="row.key"
            type="button"
            @click="emit('go', row.key)"
            :aria-label="'试用' + row.name + '示例'"
            class="grid min-h-14 w-full cursor-pointer grid-cols-[1fr_6rem_3rem] items-center gap-2 border-b border-border-light px-4 text-left text-sm tabular-nums hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:grid-cols-[1fr_7rem_1.2fr_5rem] sm:px-5 sm:text-base"
          >
            <span class="flex items-center gap-1 font-medium text-primary">
              {{ row.name }}
              <ArrowRightIcon class="size-4 shrink-0" />
            </span>
            <span class="hidden text-text-secondary sm:block">{{ row.size }}</span>
            <span class="flex items-center gap-4">
              <span class="whitespace-nowrap">{{ row.visible }} / {{ row.total }}</span>
              <span
                class="hidden h-2 max-w-36 flex-1 overflow-hidden rounded-full bg-border-light sm:block"
              >
                <span
                  class="block h-full rounded-full bg-primary"
                  :style="{ width: (row.visible / row.total) * 100 + '%' }"
                ></span>
              </span>
            </span>
            <span class="text-right font-semibold">
              {{ Math.round((row.visible / row.total) * 100) }}%
            </span>
          </button>
          <p class="p-5 text-sm leading-relaxed text-text-secondary">
            可见高度已扣除标题和操作区。出站中的 TLS 文本框还要单独滚动，可见 84 px，内容高 244
            px。点击任一行可试用对应的模拟表单。
          </p>
        </section>
        <section class="min-w-0 rounded-surface border border-border bg-bg-secondary px-5">
          <h2 class="border-b border-border-light py-5 text-lg font-semibold">
            29 处共用面板的处理建议
          </h2>
          <div
            v-for="plan of plans"
            :key="plan.title"
            class="space-y-2 border-b border-border-light py-5 last:border-b-0"
          >
            <h3 class="flex items-center justify-between text-base font-semibold">
              {{ plan.title }}
              <span class="text-primary">{{ plan.count }} 处</span>
            </h3>
            <p class="text-base leading-relaxed">{{ plan.suggestion }}</p>
            <p class="text-sm leading-relaxed text-text-secondary">{{ plan.examples }}</p>
          </div>
        </section>
      </div>
    </div>
  </article>
</template>
