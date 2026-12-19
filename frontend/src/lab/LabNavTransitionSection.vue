<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Card } from '../shared/ui'
import { useNavIndicator } from '../shared/ui/useNavIndicator'
import {
  navTransitionModes,
  pillModes,
  sampleDestinations,
  type NavTransitionMode,
} from './navTransitionPreview'

const { t } = useI18n()
const mode = ref<NavTransitionMode>('glide')
const active = ref(4)
const forward = ref(true)
const slow = ref(false)
const usesPill = computed(() => pillModes.has(mode.value))
const page = computed(() => sampleDestinations[active.value]!)

const list = ref<HTMLElement | null>(null)
const pill = ref<HTMLElement | null>(null)
const { measure } = useNavIndicator({
  scroller: list,
  content: list,
  indicator: pill,
  selector: '[aria-current="page"]',
})
watch([active, mode], measure, { flush: 'post' })

function go(index: number) {
  if (index === active.value) return
  forward.value = index > active.value
  active.value = index
}
</script>

<template>
  <section
    id="nav-transitions"
    aria-labelledby="nav-transitions-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="max-w-2xl">
      <h2
        id="nav-transitions-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.navTransitions.title') }}
      </h2>
      <p class="mt-1 text-text-secondary">{{ t('lab.navTransitions.intro') }}</p>
    </div>

    <Card class="space-y-4">
      <div
        role="radiogroup"
        :aria-label="t('lab.navTransitions.options')"
        class="grid gap-2 sm:grid-cols-2 xl:grid-cols-4"
      >
        <button
          v-for="option in navTransitionModes"
          :key="option"
          type="button"
          role="radio"
          :aria-checked="mode === option"
          class="lab-navfx-option"
          @click="mode = option"
        >
          <span class="flex items-center gap-2 font-medium">
            {{ t(`lab.navTransitions.modes.${option}.name`) }}
            <span
              v-if="option === 'glide'"
              class="rounded-pill bg-primary-100 px-2 text-[11px] text-primary-700 dark:bg-primary-900/40 dark:text-primary-300"
            >
              {{ t('lab.navTransitions.recommended') }}
            </span>
          </span>
          <span class="mt-1 block text-xs text-text-secondary">
            {{ t(`lab.navTransitions.modes.${option}.detail`) }}
          </span>
        </button>
      </div>

      <label class="inline-flex items-center gap-2 text-xs text-text-secondary">
        <input
          v-model="slow"
          type="checkbox"
          class="h-4 w-4"
        />
        {{ t('lab.navTransitions.slow') }}
      </label>

      <div
        class="lab-navfx"
        :class="[`is-${mode}`, { 'is-slow': slow, 'is-back': !forward }]"
      >
        <nav
          ref="list"
          class="navigation-topbar lab-navfx-bar"
          :aria-label="t('lab.navTransitions.options')"
        >
          <span
            v-show="usesPill"
            ref="pill"
            class="nav-active-indicator"
            aria-hidden="true"
          />
          <ul class="topbar-destinations">
            <li
              v-for="(destination, index) in sampleDestinations"
              :key="destination.key"
            >
              <button
                type="button"
                class="nav-destination"
                :class="{
                  selected: !usesPill && index === active,
                  'lab-navfx-current': usesPill && index === active,
                }"
                :aria-current="index === active ? 'page' : undefined"
                @click="go(index)"
              >
                <span>{{ t(`nav.${destination.key}`) }}</span>
              </button>
            </li>
          </ul>
        </nav>

        <div class="lab-navfx-stage">
          <Transition :name="mode === 'current' ? undefined : `navfx-${mode}`">
            <article
              :key="page.key"
              class="lab-navfx-page"
            >
              <h3 class="text-base font-semibold">{{ t(`nav.${page.key}`) }}</h3>
              <ul class="mt-3 divide-y divide-border rounded-control border border-border">
                <li
                  v-for="row in page.rows"
                  :key="row.name"
                  class="flex items-center justify-between gap-4 px-3 py-2"
                >
                  <span class="min-w-0 truncate">{{ row.name }}</span>
                  <span
                    class="shrink-0 text-xs"
                    :class="row.tone === 'warn' ? 'text-warning' : 'text-text-secondary'"
                  >
                    {{ row.detail }}
                  </span>
                </li>
              </ul>
            </article>
          </Transition>
        </div>
      </div>
    </Card>
  </section>
</template>

<style src="./nav-transition-preview.css"></style>
