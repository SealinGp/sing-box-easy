<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '../../../shared/ui'
import type { ManagedSnapshot } from '../client'
import type { PolicyHandoff } from '../policyHandoff'
const props = defineProps<{
  reliable: boolean
  handoff: PolicyHandoff
  snapshot: ManagedSnapshot
}>()
defineEmits<{ separate: [] }>()
const { t } = useI18n()
const original = computed(() => props.handoff.original)
const group = computed(() => props.snapshot.groups.find((g) => g.id === original.value?.group_id))
const resolver = computed(() => group.value?.name || original.value?.dns_server)
</script>
<template>
  <div
    v-if="handoff.decision === 'ip'"
    class="rounded-control bg-bg-tertiary p-3 text-sm"
  >
    {{ t('managed.guide.ip', { tag: handoff.tag }) }}
  </div>
  <div
    v-else
    class="space-y-3 text-sm"
  >
    <fieldset class="space-y-2">
      <legend class="mb-1 break-words font-medium">
        {{ t('managed.guide.forSet', { tag: handoff.tag }) }}
      </legend>
      <label
        v-if="resolver"
        class="flex cursor-pointer items-start gap-2 rounded-control border border-border p-3 has-checked:border-primary"
      >
        <input
          v-model="handoff.decision"
          type="radio"
          name="dns-decision"
          class="mt-1"
          value="inherit"
        />
        <span class="min-w-0 break-words">
          {{ t('managed.guide.inherit') }} ·
          <strong>{{ resolver }}</strong>
          <span
            v-if="group"
            class="block text-xs text-text-secondary"
          >
            {{ group.servers.join(' + ') }}
          </span>
          <span
            v-if="original?.dns_match"
            class="block text-xs text-text-secondary"
          >
            {{ t('managed.guide.custom') }}
          </span>
        </span>
      </label>
      <label
        class="flex cursor-pointer items-start gap-2 rounded-control border border-border p-3 has-checked:border-primary has-disabled:opacity-60"
      >
        <input
          v-model="handoff.decision"
          type="radio"
          name="dns-decision"
          class="mt-1"
          value="fallback"
          :disabled="!reliable"
        />
        <span>
          {{ t('managed.guide.fallback') }}
          <span class="mt-1 block text-xs text-text-secondary">{{ t('managed.guide.skip') }}</span>
        </span>
      </label>
      <label
        v-if="!resolver"
        class="flex cursor-pointer items-start gap-2 rounded-control border border-border p-3 has-checked:border-primary"
      >
        <input
          v-model="handoff.decision"
          type="radio"
          name="dns-decision"
          class="mt-1"
          value="specific"
        />
        <span>
          {{ t('managed.guide.specific') }}
          <span
            v-if="original"
            class="mt-1 block text-xs text-text-secondary"
          >
            {{ t('managed.guide.scope') }}
          </span>
        </span>
      </label>
    </fieldset>
    <Button
      v-if="original"
      variant="ghost"
      size="sm"
      @click="$emit('separate')"
    >
      {{ t('managed.guide.separate') }}
    </Button>
  </div>
</template>
