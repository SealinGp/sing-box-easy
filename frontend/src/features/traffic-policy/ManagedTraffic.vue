<script setup lang="ts">
import ActivationNotice from '../../shared/config/ActivationNotice.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button, Card, Skeleton } from '../../shared/ui'
import Select from '../../shared/ui/volt/Select.vue'
import Popover from '../../shared/ui/volt/Popover.vue'
import DNSGroupForm from './DNSGroupForm.vue'
import PolicyRepair from './internal/PolicyRepair.vue'
import ManagedPolicyEditor from './internal/ManagedPolicyEditor.vue'
import ManagedGroupList from './internal/ManagedGroupList.vue'
import ManagedPolicyList from './internal/ManagedPolicyList.vue'
import ManagedPlanPreview from './ManagedPlanPreview.vue'
import { useManagedTraffic } from './internal/useManagedTraffic'

const { t } = useI18n()
const {
  uncertain,
  sections,
  conflicts,
  reason,
  pending,
  issue,
  reading,
  resume,
  dismiss,
  handoff,
  separate,
  groupsPage,
  snapshot,
  loading,
  busy,
  error,
  feedbackPolicyId,
  feedback,
  policy,
  conditions,
  plan,
  panelOpen,
  panel,
  panelKind,
  groupDraft,
  inlineGroupId,
  targetGroup,
  targetPolicy,
  replacement,
  replacementSearch,
  replacementSelect,
  dnsSearch,
  dnsAnchor,
  dnsSelect,
  dnsChoice,
  dependencies,
  missingServers,
  refreshGroupServers,
  loadingServers,
  serialized,
  refresh,
  cancelPolicy,
  previewGroup,
  clearPlan,
  openPolicy,
  openGroup,
  quickGroup,
  createReplacement,
  cancelGroup,
  deleteGroup,
  policyAction,
  preview,
  previewPolicy,
  commit,
  panelClosed,
} = useManagedTraffic()
const editor = ref<InstanceType<typeof ManagedPolicyEditor>>()
function createGroup(event: Event) {
  dnsAnchor.value = editor.value?.dnsAnchor
  dnsSelect.value = editor.value?.dnsSelect
  void quickGroup(event)
}
</script>
<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold">
          {{ t(groupsPage ? 'lab.resolverGroups' : 'lab.trafficPolicies') }}
        </h1>
        <p class="mt-2 text-sm text-text-secondary">
          {{ t('managed.description') }}
        </p>
      </div>
      <div class="flex gap-2">
        <Button
          variant="ghost"
          :disabled="busy || reading || panelOpen || !!plan || !!inlineGroupId"
          @click="refresh()"
        >
          {{ t('managed.refresh') }}
        </Button>
        <Button
          v-if="groupsPage"
          :disabled="busy || reading || !!inlineGroupId || !snapshot || snapshot.recovery"
          @click="openGroup($event)"
        >
          {{ t('lab.createDnsGroup') }}
        </Button>
        <Button
          v-else
          :disabled="busy || reading || !!policy || !snapshot || snapshot.recovery"
          @click="openPolicy()"
        >
          {{ t('lab.addTrafficPolicy') }}
        </Button>
      </div>
    </header>
    <div
      v-if="pending && !reading"
      role="status"
      class="flex flex-wrap items-center gap-2 rounded-control border border-border p-3 text-sm"
    >
      <span class="min-w-0 flex-1 break-words">
        {{ issue || t('managed.guide.pending', { tag: pending.tag }) }}
      </span>
      <Button
        v-if="issue"
        size="sm"
        variant="secondary"
        @click="resume"
      >
        {{ t('managed.refresh') }}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        @click="dismiss"
      >
        {{ t('managed.guide.later') }}
      </Button>
    </div>
    <ActivationNotice
      v-if="feedback && !feedbackPolicyId"
      :message="feedback"
    />
    <p
      v-if="error && !policy && !panelOpen && !inlineGroupId"
      role="alert"
      class="text-sm text-danger"
    >
      {{ error }}
    </p>
    <div
      v-if="loading"
      class="space-y-3"
      aria-busy="true"
    >
      <Skeleton
        v-for="n in 3"
        :key="n"
        class="h-24 w-full"
      />
    </div>
    <template v-else-if="snapshot">
      <Card v-if="!groupsPage && snapshot.dns_repairs?.length && !snapshot.recovery && !policy">
        <p class="text-sm">{{ t('managed.legacyIP') }} · {{ snapshot.dns_repairs.join('、') }}</p>
        <Button
          size="sm"
          variant="secondary"
          :disabled="busy"
          @click="preview({ action: 'normalize_dns' })"
        >
          {{ t('managed.normalize') }}
        </Button>
      </Card>
      <Card v-if="snapshot.recovery">
        <h2 class="font-semibold">{{ t('managed.recovery') }}</h2>
        <p class="my-3 text-sm">{{ t('managed.recoveryHelp') }}</p>
        <div class="flex flex-wrap gap-2">
          <Button
            :disabled="busy"
            @click="preview({ action: 'recover_accept' })"
          >
            {{ t('managed.recoverAccept') }}
          </Button>
          <Button
            variant="secondary"
            :disabled="busy"
            @click="preview({ action: 'recover_discard' })"
          >
            {{ t('managed.recoverDiscard') }}
          </Button>
        </div>
      </Card>
      <template v-if="groupsPage">
        <ManagedGroupList
          :snapshot="snapshot"
          :editing-id="inlineGroupId"
          :busy="busy || reading"
          :missing-servers="missingServers"
          @edit="openGroup"
          @remove="deleteGroup"
        >
          <template #editor>
            <Card v-if="groupDraft">
              <DNSGroupForm
                :key="groupDraft.id"
                :initial="groupDraft"
                :groups="snapshot.groups"
                :servers="snapshot.servers"
                :loading-servers="loadingServers"
                @open-servers="refreshGroupServers"
                mode="edit"
                live
                :busy="busy || !!plan"
                @cancel="cancelGroup"
                @save="previewGroup"
              />
              <p
                v-if="error"
                role="alert"
                class="text-sm text-danger"
              >
                {{ error }}
              </p>
            </Card>
          </template>
        </ManagedGroupList>
        <RouterLink
          class="inline-block text-sm text-primary underline"
          to="/dashboard/route/policies"
        >
          {{ t('lab.trafficPolicies') }} →
        </RouterLink>
      </template>
      <template v-else>
        <ManagedPolicyList
          :snapshot="snapshot"
          :editing-id="policy?.id"
          :busy="busy || reading"
          :feedback="feedback"
          :feedback-policy-id="feedbackPolicyId"
          @edit="openPolicy"
          @review="policyAction"
        >
          <template #create>
            <ManagedPolicyEditor
              v-if="policy && !policy.id"
              ref="editor"
              v-model="policy"
              :handoff="handoff"
              @separate="separate"
              v-model:conditions="conditions"
              v-model:dns-choice="dnsChoice"
              v-model:dns-search="dnsSearch"
              :snapshot="snapshot"
              :busy="busy"
              :error="error"
              :plan="panelOpen ? null : plan"
              v-bind="{ sections, conflicts, reason, uncertain }"
              @refresh="refresh"
              @preview="previewPolicy"
              @cancel="cancelPolicy"
              @apply="commit"
              @back="clearPlan"
              @create-group="createGroup"
            />
          </template>
          <template #editor>
            <ManagedPolicyEditor
              v-if="policy?.id"
              ref="editor"
              v-model="policy"
              :handoff="handoff"
              @separate="separate"
              v-model:conditions="conditions"
              v-model:dns-choice="dnsChoice"
              v-model:dns-search="dnsSearch"
              :snapshot="snapshot"
              :busy="busy"
              :error="error"
              :plan="panelOpen ? null : plan"
              v-bind="{ sections, conflicts, reason, uncertain }"
              @refresh="refresh"
              @preview="previewPolicy"
              @cancel="cancelPolicy"
              @apply="commit"
              @back="clearPlan"
              @create-group="createGroup"
            />
          </template>
        </ManagedPolicyList>
        <RouterLink
          class="inline-block text-sm text-primary underline"
          to="/dashboard/dns/groups"
        >
          {{ t('lab.resolverGroups') }} →
        </RouterLink>
      </template>
      <ManagedPlanPreview
        v-if="plan && !panelOpen && !policy"
        :uncertain="uncertain"
        :plan="plan"
        :busy="busy"
        :error="error"
        @apply="commit"
        @back="clearPlan"
      />
    </template>
    <Popover
      ref="panel"
      panel-class="w-[min(44rem,calc(100vw-2rem))]"
      @hide="panelClosed"
    >
      <div class="w-[min(42rem,calc(100vw-4rem))] space-y-4">
        <DNSGroupForm
          v-if="panelKind === 'group' && groupDraft && !plan"
          :key="groupDraft.id + groupDraft.name"
          :initial="groupDraft"
          :groups="snapshot?.groups ?? []"
          :servers="snapshot?.servers ?? []"
          :loading-servers="loadingServers"
          @open-servers="refreshGroupServers"
          :mode="groupDraft.id ? 'edit' : 'create'"
          live
          :busy="busy"
          @cancel="cancelGroup"
          @save="previewGroup"
        />
        <template v-if="panelKind === 'deleteGroup' && !plan">
          <h2 class="font-semibold">
            {{ t('managed.deleteNamed', { name: targetGroup?.name }) }}
          </h2>
          <p class="text-sm">{{ t('managed.deleteExplanation') }}</p>
          <p>{{ t('managed.usedBy', { n: dependencies.length }) }}</p>
          <ul class="list-inside list-disc text-sm">
            <li
              v-for="p in dependencies"
              :key="p.id"
            >
              {{ p.name }} · {{ t('managed.' + p.status) }}
            </li>
          </ul>
          <Select
            v-if="dependencies.length"
            ref="replacementSelect"
            v-model="replacement"
            @filter="replacementSearch = $event.value"
            :options="snapshot?.groups.filter((g) => g.id !== targetGroup?.id)"
            option-label="name"
            option-value="id"
            filter
            :aria-label="t('managed.replacement')"
            :placeholder="t('managed.replacement')"
            class="w-full"
            @change="clearPlan"
          >
            <template #footer>
              <button
                type="button"
                class="w-full border-t border-border p-3 text-left text-primary"
                @click="createReplacement"
              >
                + {{ t('lab.createDnsGroup') }}
              </button>
            </template>
          </Select>
          <button
            v-if="dependencies.length"
            type="button"
            class="block text-sm text-primary underline"
            @click="createReplacement"
          >
            {{ t('lab.createDnsGroup') }}
          </button>
          <Button
            :disabled="busy || (dependencies.length > 0 && !replacement)"
            @click="
              preview({
                action: 'delete_group',
                id: targetGroup?.id,
                replacement,
              })
            "
          >
            {{ t('managed.preview') }}
          </Button>
          <Button
            variant="ghost"
            :disabled="busy"
            @click="preview({ action: 'detach_group', id: targetGroup?.id })"
          >
            {{ t('managed.detachGroup') }}
          </Button>
        </template>
        <template v-if="panelKind === 'policyAction' && targetPolicy && !plan">
          <h2 class="font-semibold">{{ targetPolicy.name }}</h2>
          <p class="text-sm">{{ t('managed.driftHelp') }}</p>
          <PolicyRepair
            v-if="snapshot && targetPolicy.status === 'modified'"
            :snapshot="snapshot"
            :policy="targetPolicy"
            :busy="busy"
            @preview="preview"
          />
          <details class="text-xs">
            <summary>{{ t('managed.savedRules') }}</summary>
            <pre class="max-h-64 overflow-auto">{{
              serialized({
                route: targetPolicy.route_members,
                dns: targetPolicy.dns_members,
              })
            }}</pre>
          </details>
          <div class="flex flex-wrap gap-2">
            <Button
              v-if="targetPolicy.status === 'synced'"
              :disabled="busy"
              @click="preview({ action: 'delete_policy', id: targetPolicy.id })"
            >
              {{ t('managed.removeOwned') }}
            </Button>
            <Button
              v-if="targetPolicy.can_adopt"
              :disabled="busy"
              @click="preview({ action: 'accept_policy', id: targetPolicy.id })"
            >
              {{ t('managed.accept') }}
            </Button>
            <Button
              v-if="targetPolicy.status === 'missing'"
              :disabled="busy"
              @click="preview({ action: 'restore_policy', id: targetPolicy.id })"
            >
              {{ t('managed.restore') }}
            </Button>
            <Button
              variant="secondary"
              :disabled="busy"
              @click="preview({ action: 'detach_policy', id: targetPolicy.id })"
            >
              {{ t('managed.detach') }}
            </Button>
          </div>
        </template>
        <p
          v-if="error"
          role="alert"
          class="text-sm text-danger"
        >
          {{ error }}
        </p>
        <template v-if="plan">
          <h2 class="font-semibold">{{ t('managed.proposed') }}</h2>
          <p class="text-sm">
            {{ t('managed.affected') }}:
            {{ plan.affected.join(', ') || t('managed.metadataOnly') }}
          </p>
          <p class="text-xs text-text-secondary">
            {{ t('managed.validation') }}
          </p>
          <pre
            v-if="plan.command.group"
            class="max-h-40 overflow-auto text-xs"
            >{{ serialized(plan.command.group) }}</pre
          >
          <details open>
            <summary class="text-sm">{{ t('managed.after') }}</summary>
            <pre class="max-h-64 overflow-auto text-xs">{{ serialized(plan.after) }}</pre>
          </details>
          <details>
            <summary class="text-sm">{{ t('managed.before') }}</summary>
            <pre class="max-h-64 overflow-auto text-xs">{{ serialized(plan.before) }}</pre>
          </details>
          <div class="flex justify-end gap-2">
            <Button
              variant="ghost"
              :disabled="busy"
              @click="plan = null"
            >
              {{ t('managed.back') }}
            </Button>
            <Button
              :disabled="busy"
              @click="commit"
            >
              {{
                t(
                  uncertain
                    ? 'managed.ux.compare'
                    : plan.config_changed === false
                      ? 'managed.ux.saveMetadata'
                      : 'managed.apply',
                )
              }}
            </Button>
          </div>
        </template>
      </div>
    </Popover>
  </section>
</template>
