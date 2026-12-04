<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n()

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowTopRightOnSquareIcon, MoonIcon, SunIcon } from '@heroicons/vue/24/outline'
import CopyIcon from '../shared/ui/CopyIcon.vue'
import Skeleton from '../shared/ui/Skeleton.vue'
import { contrastRatio, coolorsUrl, getLabPalette, labPalettes, LOGO_COLORS } from './palettes'

const route = useRoute()
const router = useRouter()
const chosen = ref(getLabPalette(route.query.palette).id)
const palette = computed(() => getLabPalette(chosen.value))
const iframe = ref<HTMLIFrameElement | null>(null)
const ready = ref(false)
// Keep one document mounted: changing color must not discard an edited field.
const previewUrl = `/lab/palette-preview?palette=${encodeURIComponent(chosen.value)}`
const colorList = computed(() => palette.value.colors.join(', '))
const roles = computed(() => [
  {
    get name() {
      return t('lab.canvas')
    },
    color: palette.value.canvas,
  },
  {
    get name() {
      return t('lab.card')
    },
    color: palette.value.surface,
  },
  {
    get name() {
      return t('lab.action')
    },
    color: palette.value.primary,
  },
  {
    get name() {
      return t('lab.accent')
    },
    color: palette.value.accent,
  },
  {
    get name() {
      return t('lab.text')
    },
    color: palette.value.ink,
  },
])
const contrast = computed(() => [
  {
    get name() {
      return t('lab.bodyCard')
    },
    value: contrastRatio(palette.value.ink, palette.value.surface),
  },
  {
    get name() {
      return t('lab.mutedCard')
    },
    value: contrastRatio(palette.value.muted, palette.value.surface),
  },
  {
    get name() {
      return t('lab.buttonLabel')
    },
    value: contrastRatio(palette.value.onPrimary, palette.value.primary),
  },
])
function sendPalette() {
  iframe.value?.contentWindow?.postMessage(
    { type: 'sbe:palette', id: chosen.value, locale: locale.value },
    window.location.origin,
  )
}
function onMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== iframe.value?.contentWindow)
    return
  if (event.data?.type === 'sbe:palette-ready') {
    ready.value = true
    sendPalette()
  }
}
watch(locale, sendPalette)
watch(chosen, () => {
  sendPalette()
  if (route.query.palette !== chosen.value)
    void router.replace({ query: { ...route.query, palette: chosen.value }, hash: route.hash })
})
watch(
  () => route.query.palette,
  (id) => {
    chosen.value = getLabPalette(id).id
  },
)
onMounted(() => window.addEventListener('message', onMessage))
onBeforeUnmount(() => window.removeEventListener('message', onMessage))
</script>

<template>
  <section
    id="palettes"
    aria-labelledby="palette-title"
    class="palette-studio scroll-mt-4 space-y-4"
  >
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2
          id="palette-title"
          class="text-lg font-semibold"
        >
          {{ t('lab.colorDirections') }}
        </h2>
        <p class="mt-1 text-sm text-text-secondary">
          {{ t('lab.oneBrandFourWaysToWorkChooseADirectionAnd') }}
        </p>
      </div>
      <div
        class="flex flex-wrap gap-3 font-mono text-[11px] text-text-secondary [&_span]:inline-flex [&_span]:items-center [&_span]:gap-1.5 [&_i]:size-4 [&_i]:rounded [&_i]:border [&_i]:border-border"
        :aria-label="t('lab.fixedLogoColors')"
      >
        <span
          v-for="color in LOGO_COLORS"
          :key="color"
        >
          <i :style="{ background: color }" />
          {{ color }}
        </span>
      </div>
    </header>
    <fieldset class="grid grid-cols-4 gap-3 max-[1100px]:grid-cols-2 max-[640px]:gap-2.5">
      <legend class="sr-only">{{ t('lab.chooseAPalette') }}</legend>
      <label
        v-for="option in labPalettes"
        :key="option.id"
        class="flex min-w-0 cursor-pointer flex-col gap-3 rounded-[10px] border p-3.5 max-[640px]:p-3 [&.is-current]:outline-2 [&.is-current]:outline-[var(--direction-focus)] [&.is-current]:outline-offset-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--direction-focus)] has-[:focus-visible]:outline-offset-3 [&_p]:text-[11px] [&_p]:leading-normal"
        :class="{ 'is-current': option.id === chosen }"
        :style="{
          background: option.surface,
          color: option.ink,
          borderColor: option.border,
          colorScheme: option.mode,
          '--direction-focus': option.primary,
        }"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-2 text-[13px] max-[640px]:text-[12px] [&_input]:size-4 [&_input]:m-0 [&_strong]:font-semibold"
        >
          <span class="flex items-center gap-2">
            <input
              v-model="chosen"
              type="radio"
              name="lab-palette"
              :value="option.id"
              :aria-label="`${option.name} ${option.mode}`"
              :style="{ accentColor: option.primary }"
            />
            <strong>{{ option.name }}</strong>
          </span>
          <span
            class="inline-flex items-center gap-1 text-[11px]"
            :style="{ color: option.muted }"
          >
            <SunIcon
              v-if="option.mode === 'light'"
              class="h-3.5 w-3.5"
              aria-hidden="true"
            />
            <MoonIcon
              v-else
              class="h-3.5 w-3.5"
              aria-hidden="true"
            />
            {{ t('lab.' + option.mode) }}
          </span>
        </div>
        <div
          class="flex h-7 overflow-hidden rounded-[5px] [&_span]:flex-1"
          aria-hidden="true"
        >
          <span
            v-for="color in option.colors"
            :key="color"
            :style="{ background: color }"
          />
        </div>
        <p :style="{ color: option.muted }">{{ t('lab.paletteDescription.' + option.id) }}</p>
        <span
          v-if="option.recommended"
          class="mt-auto text-[10px] max-[640px]:text-[9px]"
          :style="{ color: option.muted }"
        >
          {{ t('lab.selectedForTheDashboard') }}
        </span>
      </label>
    </fieldset>
    <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
      <div aria-live="polite">
        <strong>{{ palette.name }}</strong>
        <span class="ml-2 text-xs text-text-secondary">
          {{ t('lab.' + palette.mode) }} {{ t('lab.preview') }}
        </span>
      </div>
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center gap-1 text-xs text-text-secondary">
          <CopyIcon
            :text="colorList"
            :label="t('lab.copyPaletteHexColors')"
          />
          {{ t('lab.copyColors') }}
        </span>
        <a
          :href="coolorsUrl(palette)"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1.5 text-[12px] font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-3"
        >
          {{ t('lab.openInCoolors') }}
          <ArrowTopRightOnSquareIcon
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          <span class="sr-only">{{ t('lab.opensInANewTab') }}</span>
        </a>
      </div>
    </div>
    <div class="relative overflow-hidden rounded-xl border border-border bg-bg-secondary">
      <iframe
        ref="iframe"
        :src="previewUrl"
        :title="`${palette.name} ${palette.mode} — interactive sample workspace`"
        class="block h-[780px] w-full border-0 opacity-0 [&.is-ready]:opacity-100 max-[640px]:h-[860px]"
        :class="{ 'is-ready': ready }"
        :style="{ colorScheme: palette.mode, background: palette.canvas }"
        @load="sendPalette"
      />
      <div
        v-if="!ready"
        class="pointer-events-none absolute inset-0 flex flex-col gap-5 p-6"
        role="status"
        :aria-label="t('lab.loadingPalettePreview')"
      >
        <Skeleton class="h-8 w-48" />
        <div class="grid grid-cols-3 gap-3">
          <Skeleton
            v-for="n in 3"
            :key="n"
            class="h-28 w-full"
          />
        </div>
        <Skeleton class="h-40 w-full" />
        <Skeleton class="h-48 w-full" />
      </div>
    </div>
    <div
      class="grid grid-cols-[1.5fr_1fr] gap-6 border-b border-border pt-1 pb-4 max-[640px]:grid-cols-1 max-[640px]:gap-5"
    >
      <div>
        <h3 class="text-sm font-semibold">{{ t('lab.appliedColorRoles') }}</h3>
        <div class="mt-3 flex flex-wrap gap-x-5 gap-y-3">
          <div
            v-for="role in roles"
            :key="role.name"
            class="flex items-center gap-2 text-[11px] [&_code]:block [&_code]:mt-[3px] [&_code]:text-[10px] [&_code]:text-text-secondary"
          >
            <span
              class="size-8 rounded-md border border-border"
              :style="{ background: role.color }"
            />
            <div>
              <span>{{ role.name }}</span>
              <code>{{ role.color }}</code>
            </div>
          </div>
        </div>
      </div>
      <div>
        <h3 class="text-sm font-semibold">{{ t('lab.textContrast') }}</h3>
        <dl
          class="mt-3 grid gap-1.5 text-[11px] text-text-secondary [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:tabular-nums [&_dd_span]:ml-1.5 [&_dd_span]:text-[10px]"
        >
          <div
            v-for="item in contrast"
            :key="item.name"
          >
            <dt>{{ item.name }}</dt>
            <dd>
              {{ item.value.toFixed(1) }}:1
              <span>AA</span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
    <p class="text-xs leading-relaxed text-text-secondary">
      {{ t('lab.sandstoneIsTheSelectedDashboardPaletteWarmMineralSurfacesInk') }}
    </p>
  </section>
</template>
