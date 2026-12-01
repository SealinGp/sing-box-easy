<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Dialog from '../../volt/Dialog.vue'
import Input from '../Input.vue'
import Button from '../Button.vue'
import { trafficPolicyService } from '../../services/trafficPolicy'
import { useRouteStore } from '../../stores/route'
import type { RuleSet } from '../../types/api'

const props = defineProps<{ tag: string; sets: RuleSet[] }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const store = useRouteStore()
const name = ref(props.tag)
const busy = ref(false)
const error = ref('')
const next = computed(() => name.value.trim())
const taken = computed(
  () => next.value !== props.tag && props.sets.some((s) => s.tag === next.value),
)
async function save() {
  if (busy.value || !next.value || next.value === props.tag || taken.value) return
  busy.value = true
  error.value = ''
  try {
    const plan = await trafficPolicyService.plan({
      action: 'rename_rule_set',
      id: props.tag,
      replacement: next.value,
    })
    await trafficPolicyService.commit(plan.command)
    await store.fetchRuleSets()
    emit('close')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <Dialog
    :visible="true"
    :draft="name"
    modal
    :header="t('managed.renameSet') + ' ' + tag"
    class="w-full max-w-md"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="(v) => !v && !busy && emit('close')"
  >
    <form
      class="space-y-3"
      @submit.prevent="save"
    >
      <Input
        v-model="name"
        :label="t('managed.newSetName')"
        :disabled="busy"
        :error="taken ? t('managed.setNameTaken') : error"
      />
      <p class="text-xs text-text-secondary">{{ t('managed.renameSetHint') }}</p>
      <div class="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          :disabled="busy"
          @click="emit('close')"
        >
          {{ t('common.cancel') }}
        </Button>
        <Button
          type="submit"
          :disabled="busy || !next || next === tag || taken"
        >
          {{ t('managed.renameSet') }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>
