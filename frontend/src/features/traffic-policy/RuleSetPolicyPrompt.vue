<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { PlusIcon, QueueListIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import Dialog from '../../shared/ui/volt/Dialog.vue'
import { Button, Input } from '../../shared/ui'
import { trafficPolicyService, type ManagedSnapshot } from './client'
import { attachmentIssue, tagIssue } from './policyHandoff'

const props = defineProps<{ tag: string; created?: boolean }>()
const emit = defineEmits<{ close: [navigated?: boolean] }>()
const router = useRouter()
const { t } = useI18n()
const joining = ref(false)
const loading = ref(false)
const navigating = ref(false)
const search = ref('')
const error = ref('')
const snapshot = ref<ManagedSnapshot>()
const choices = computed(() => {
  const current = snapshot.value
  if (!current) return []
  const term = search.value.trim().toLocaleLowerCase()
  return current.policies
    .map((p) => {
      const group = current.groups.find((g) => g.id === p.group_id)
      const dns = group?.name || p.dns_server || t('managed.guide.fallback')
      const issue = attachmentIssue(p, props.tag)
      return {
        p,
        dns,
        issue,
        keywords: [p.name, p.outbound, dns, ...(group?.servers ?? [])]
          .join(' ')
          .toLocaleLowerCase(),
      }
    })
    .filter((o) => o.keywords.includes(term))
})
async function showChoices() {
  if (loading.value) return
  joining.value = true
  loading.value = true
  error.value = ''
  try {
    const current = await trafficPolicyService.list()
    const issue = tagIssue(props.tag, current)
    if (issue) error.value = t('managed.guide.' + issue)
    else snapshot.value = current
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}
async function go(id?: string) {
  if (navigating.value) return
  navigating.value = true
  try {
    const failure = await router.push({
      path: '/dashboard/route/policies',
      query: { rule_set: props.tag, policy: id },
    })
    if (!failure) emit('close', true)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    navigating.value = false
  }
}
</script>
<template>
  <Dialog
    :visible="true"
    modal
    class="w-full max-w-xl wrap-anywhere"
    :header="t(created ? 'managed.guide.created' : 'managed.links.title', { tag })"
    @update:visible="emit('close')"
  >
    <div class="space-y-4">
      <p class="text-sm text-text-secondary">{{ t('managed.guide.purpose') }}</p>
      <div
        v-if="!joining || !snapshot || error"
        class="grid gap-2 sm:grid-cols-2"
      >
        <Button
          :disabled="navigating"
          @click="go()"
        >
          <PlusIcon class="size-5" />
          {{ t('managed.guide.create') }}
        </Button>
        <Button
          v-if="!error"
          variant="secondary"
          :aria-expanded="joining"
          :disabled="navigating || loading"
          @click="showChoices"
        >
          <QueueListIcon class="size-5" />
          {{ t('managed.guide.join') }}
        </Button>
      </div>
      <p
        v-if="error"
        role="alert"
        class="text-sm text-danger"
      >
        {{ error }}
        <Button
          v-if="joining"
          variant="ghost"
          size="sm"
          @click="showChoices"
        >
          {{ t('managed.refresh') }}
        </Button>
      </p>
      <p
        v-else-if="loading"
        role="status"
      >
        {{ t('common.loading') }}
      </p>
      <div
        v-else-if="joining && snapshot"
        class="space-y-2"
      >
        <Input
          v-model="search"
          :aria-label="t('managed.guide.search')"
          :placeholder="t('managed.guide.search')"
        />
        <div
          class="max-h-[40vh] divide-y divide-border overflow-y-auto rounded-control border border-border"
        >
          <p
            v-if="!choices.length"
            class="p-3 text-sm text-text-secondary"
          >
            {{ t('managed.guide.empty') }}
          </p>
          <button
            v-for="{ p, dns, issue } in choices"
            :key="p.id"
            type="button"
            :disabled="!!issue || navigating"
            class="flex w-full items-center gap-3 p-3 text-left text-sm enabled:hover:bg-bg-tertiary focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary disabled:text-text-secondary"
            @click="go(p.id)"
          >
            <span class="min-w-0 flex-1 break-words">
              <strong>{{ p.name }}</strong>
              <span class="mt-1 block text-xs text-text-secondary">
                {{ t('lab.outbound') }} · {{ p.outbound || '—' }}　DNS · {{ dns }}
              </span>
              <span
                v-if="issue"
                class="mt-1 block text-xs"
              >
                {{ t('managed.guide.' + issue) }}
              </span>
            </span>
            <ChevronRightIcon
              v-if="!issue"
              class="size-4 shrink-0"
            />
          </button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          @click="go()"
        >
          <PlusIcon class="size-4" />
          {{ t('managed.guide.create') }}
        </Button>
      </div>
    </div>
    <template #footer>
      <Button
        variant="ghost"
        @click="emit('close')"
      >
        {{ t('managed.guide.later') }}
      </Button>
    </template>
  </Dialog>
</template>
