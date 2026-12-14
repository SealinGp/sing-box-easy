<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CoreBuild } from '../../shared/config/coreInfo'

const props = defineProps<{
  installed?: CoreBuild
  target?: CoreBuild
  revision: string
  catalog: string
}>()
const { t } = useI18n()
const fields = computed(() => {
  const build = props.installed
  return [
    ['revision', props.revision],
    ['binary', build?.sha256],
    ['tags', build?.tags?.join(', ')],
    ['schema', build?.schema?.sha256],
    [
      'references',
      Object.entries(build?.schema?.references ?? {})
        .map(([tag, n]) => tag + ' × ' + n)
        .join(' · '),
    ],
    ['operations', build?.operations?.join(', ')],
  ].map(([key, value]) => ({
    label: t('compatibility.' + key),
    value: value || t('compatibility.unknown'),
  }))
})
</script>
<template>
  <details class="text-xs text-text-secondary">
    <summary class="cursor-pointer py-1 font-medium hover:text-text-primary">
      {{ t('compatibility.details') }} · {{ t('compatibility.catalog', { version: catalog }) }}
    </summary>
    <dl class="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_minmax(0,1fr)]">
      <template
        v-for="field in fields"
        :key="field.label"
      >
        <dt class="font-medium text-text-primary">{{ field.label }}</dt>
        <dd class="break-all font-mono">{{ field.value }}</dd>
      </template>
      <template v-if="target">
        <dt class="font-medium text-text-primary">{{ target.version }}</dt>
        <dd class="break-all font-mono">{{ target.operations?.join(', ') }}</dd>
      </template>
    </dl>
  </details>
</template>
