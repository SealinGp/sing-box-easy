<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { example, scenes, type Scene } from './guide'
import { ServerStackIcon, ArrowLongRightIcon, GlobeAltIcon } from '@heroicons/vue/24/outline'
const { t } = useI18n()
const scene = ref<Scene>('tunnel')
const nodes = computed(() => example(scene.value))
</script>
<template>
  <div class="space-y-3">
    <div class="flex flex-wrap gap-1">
      <button
        v-for="r in scenes"
        :key="r"
        type="button"
        class="rounded-lg px-3 py-2 text-xs text-text-secondary hover:bg-bg-secondary aria-pressed:bg-primary/10 aria-pressed:text-primary"
        :aria-pressed="scene === r"
        @click="scene = r"
      >
        {{ t('machine.' + r) }}
      </button>
    </div>
    <div class="flex flex-col items-center justify-center gap-1 lg:flex-row">
      <div class="text-xs font-medium">
        {{ t(scene === 'gateway' ? 'machine.lan' : 'machine.app') }}
      </div>
      <template
        v-for="(node, i) in nodes"
        :key="i"
      >
        <ArrowLongRightIcon class="size-6 shrink-0 text-primary max-lg:rotate-90" />
        <div class="w-full min-w-0 rounded-xl border border-border bg-bg-primary p-3 lg:max-w-64">
          <div class="flex items-center gap-2 text-sm font-semibold">
            <ServerStackIcon class="size-4 text-primary" />
            {{ String.fromCharCode(65 + i) }} · {{ t('machine.' + node.role) }}
          </div>
          <div class="my-2 flex items-center gap-2 text-[11px] text-text-secondary">
            <span>sing-box-easy</span>
            <span class="flex-1 border-t border-dashed border-current"></span>
            {{ t('machine.controls') }} ↓
          </div>
          <div class="rounded-lg bg-bg-secondary p-2 text-center text-xs">
            <strong>sing-box</strong>
            <div class="mt-2 flex items-center justify-between gap-2">
              <span>{{ t('nav.inbounds') }}</span>
              <span class="font-mono text-primary">{{ node.input }}</span>
            </div>
            <div class="my-1 text-text-secondary">↓ {{ t('nav.route') }} ↓</div>
            <div class="flex items-center justify-between gap-2">
              <span>
                {{ t(node.output === 'WireGuard' ? 'nav.endpoints' : 'machine.outbound') }}
              </span>
              <span class="font-mono text-primary">{{ node.output }}</span>
            </div>
          </div>
        </div>
      </template>
      <ArrowLongRightIcon class="size-6 shrink-0 text-primary max-lg:rotate-90" />
      <div class="flex items-center gap-1 text-xs font-medium">
        <GlobeAltIcon class="size-4" />
        {{
          scene === 'tunnel'
            ? t('machine.peer')
            : nodes.length === 1
              ? t('machine.next')
              : 'Internet'
        }}
      </div>
    </div>
    <p class="text-center text-xs text-text-secondary">{{ t('machine.teach') }}</p>
  </div>
</template>
