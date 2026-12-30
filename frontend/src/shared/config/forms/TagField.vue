<script setup lang="ts">
/** The tag of an existing entity. Saving a new tag updates its references. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Input from '../../ui/Input.vue'
import { tagIssue } from '../tagEdit'

const props = defineProps<{
  original: string
  taken: readonly string[]
  /** Why the tag cannot be edited here, when another feature owns it. */
  locked?: string
}>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const issue = computed(() => tagIssue(model.value, props.original, props.taken))
</script>

<template>
  <div>
    <Input
      v-model="model"
      :label="t('editor.tagEdit.label')"
      :disabled="!!locked"
      :error="issue ? t(issue) : undefined"
    />
    <p
      v-if="locked"
      class="mt-1 text-xs text-text-secondary"
    >
      {{ locked }}
    </p>
    <p
      v-else-if="!issue && model !== original"
      role="status"
      class="mt-1 text-xs text-text-secondary"
    >
      {{ t('editor.tagEdit.renameHint') }}
    </p>
  </div>
</template>
