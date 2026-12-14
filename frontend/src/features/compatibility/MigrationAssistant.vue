<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { coreProfile } from '../../shared/config/coreProfile'
import {
  changes,
  type ChangeStatus,
  type Draft,
  type Preview,
} from '../../shared/config/downloads/client'
import { migrationRequest, migrationToken } from './migration'
import Button from '../../shared/ui/Button.vue'
import Alert from '../../shared/ui/Alert.vue'

const props = defineProps<{ source: string; revision: string; canSave: boolean }>()
const emit = defineEmits<{ saved: [status: ChangeStatus] }>()
const { t, te } = useI18n()
const choice = ref<Draft['choice']>()
const options = ['preserve', 'persist'] as const
const busy = ref(false)
const error = ref('')
const plan = ref<Preview>()
const draft = computed(() => migrationRequest(props.source, props.revision, choice.value))
const token = computed(() => migrationToken(plan.value, draft.value, props.canSave))
function reset() {
  plan.value = undefined
  error.value = ''
}
watch(draft, reset, { flush: 'sync' })
watch(
  () => props.revision,
  () => {
    choice.value = undefined
  },
)
async function submit() {
  const input = draft.value
  if (!input || busy.value) return
  const id = token.value
  busy.value = true
  error.value = ''
  try {
    if (!plan.value) {
      const result = await changes.preview(input)
      if (input === draft.value && result.revision === input.revision) plan.value = result
    } else if (id && props.canSave) {
      const result = await changes.commit(id, false)
      reset()
      emit('saved', result)
      void coreProfile.refresh()
    }
  } catch (e) {
    if (input !== draft.value) return
    reset()
    const code = 'downloads.errors.' + (e instanceof Error ? e.message : '')
    error.value = te(code) ? code : 'downloads.errors.unavailable'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section
    class="min-w-0 space-y-3 border-t border-border pt-3"
    :aria-busy="busy"
  >
    <h4 class="font-semibold">{{ t('downloads.assistant') }}</h4>
    <fieldset
      v-if="source === 'store_rdrc'"
      :disabled="busy"
      class="space-y-2"
    >
      <legend class="font-medium">{{ t('downloads.retention') }}</legend>
      <label
        v-for="option in options"
        :key="option"
        class="flex cursor-pointer items-start gap-2"
      >
        <input
          v-model="choice"
          type="radio"
          class="mt-1 accent-primary"
          name="retention"
          :value="option"
        />
        {{ t('downloads.' + option) }}
      </label>
    </fieldset>
    <Alert
      v-if="error"
      type="error"
    >
      {{ t(error) }}
    </Alert>
    <div
      v-if="plan"
      role="status"
      class="space-y-2"
    >
      <p>{{ t('downloads.checked', { version: plan.version, warnings: plan.warnings }) }}</p>
      <ul
        class="max-h-64 space-y-2 overflow-auto rounded-control border border-border bg-bg-secondary p-3"
      >
        <li
          v-for="edit in plan.edits"
          :key="edit.path"
          class="break-all"
        >
          <code class="block text-xs">{{ edit.path }}</code>
          <del
            v-if="edit.before"
            class="mr-2 text-danger"
          >
            {{ edit.before }}
          </del>
          <span v-else>{{ t('downloads.added') }}</span>
          <span aria-hidden="true">→</span>
          <ins
            v-if="edit.after"
            class="text-success"
          >
            {{ edit.after }}
          </ins>
          <span v-else>{{ t('downloads.removed') }}</span>
        </li>
      </ul>
      <Alert
        v-if="plan.manual"
        type="warning"
      >
        {{ t('downloads.manual') }}
        <RouterLink
          to="/dashboard/config"
          class="underline"
        >
          {{ t('downloads.editJson') }}
        </RouterLink>
      </Alert>
      <p
        v-else
        class="text-text-secondary"
      >
        {{ t(canSave ? 'downloads.saveHint' : 'downloads.pending') }}
      </p>
    </div>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="!plan || token"
        size="sm"
        :disabled="!draft"
        :loading="busy"
        @click="submit"
      >
        {{ t(plan ? 'downloads.commit' : 'downloads.preview') }}
      </Button>
      <Button
        v-if="plan"
        size="sm"
        variant="secondary"
        :disabled="busy"
        @click="reset"
      >
        {{ t('common.cancel') }}
      </Button>
    </div>
  </section>
</template>
