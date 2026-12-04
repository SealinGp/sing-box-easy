<script setup lang="ts">
import IconButton from '../shared/ui/IconButton.vue'
import StatusIndicator from '../shared/ui/StatusIndicator.vue'
import { CheckIcon } from '@heroicons/vue/24/outline'
import { Badge, Button, Card, CopyIcon, Input, SegmentedProgress, Table } from '../shared/ui'
import Select from '../shared/ui/volt/Select.vue'
import { useLabWorkspace } from './useLabWorkspace'
const {
  t,
  rows,
  query,
  tableState,
  tableStates,
  columns,
  filteredRows,
  protocols,
  protocol,
  tag,
  server,
  port,
  enabled,
  saveFeedback,
  tagError,
  serverError,
  portError,
  saveSample,
  editSample,
} = useLabWorkspace()
</script>

<template>
  <section
    id="workspace"
    aria-labelledby="workspace-title"
    class="scroll-mt-4 space-y-4"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        id="workspace-title"
        class="text-lg font-semibold"
      >
        {{ t('lab.workingExample') }}
      </h2>
      <span class="text-xs text-text-secondary">{{ t('lab.01Composition') }}</span>
    </div>
    <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
      <Card class="min-w-0 space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 class="text-lg font-semibold">{{ t('lab.outbounds') }}</h3>
            <p class="mt-1 text-xs text-text-secondary">
              {{ t('lab.aCompactTableWithStatusIdentifiersAndRowActions') }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              action
              @click="rows.reverse()"
            >
              {{ t('lab.reverseOrder') }}
            </Button>
            <Badge variant="secondary">{{ rows.length }} {{ t('lab.samples') }}</Badge>
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_144px]">
          <Input
            v-model="query"
            :label="t('lab.searchOutbounds')"
            :placeholder="t('lab.nameServerOrProtocol')"
          />
          <div>
            <label
              for="lab-table-state"
              class="mb-1 block font-medium"
            >
              {{ t('lab.tableState') }}
            </label>
            <Select
              v-model="tableState"
              input-id="lab-table-state"
              :aria-label="t('lab.tableState')"
              :options="tableStates"
              option-label="label"
              option-value="value"
              class="w-full"
            />
          </div>
        </div>
        <Table
          :columns="columns"
          :loading="tableState === 'loading'"
          :empty="tableState === 'empty' || !filteredRows.length"
          max-height="20rem"
        >
          <template #empty>
            <p class="font-medium text-text-primary">{{ t('lab.noOutboundsToShow') }}</p>
            <p class="mt-1 text-xs">{{ t('lab.changeTheSearchOrResetTheSamples') }}</p>
          </template>
          <tr
            v-for="row in filteredRows"
            :key="row.tag"
          >
            <td>
              <p class="font-medium">{{ row.tag }}</p>
              <span class="inline-flex items-center gap-1 font-mono text-xs text-text-secondary">
                {{ row.server }}:{{ row.port }}
                <CopyIcon
                  :text="`${row.server}:${row.port}`"
                  :label="t('lab.copyAddress', { name: row.tag })"
                />
              </span>
            </td>
            <td>{{ row.protocol }}</td>
            <td>
              <StatusIndicator :variant="row.status === 'Ready' ? 'success' : 'warning'">
                {{ row.status === 'Ready' ? t('lab.ready') : t('lab.pending') }}
              </StatusIndicator>
            </td>
            <td class="col-actions">
              <IconButton
                action="edit"
                @click="editSample(row)"
                :label="t('lab.editNamed', { name: row.tag })"
              />
              <IconButton
                action="delete"
                @click="rows = rows.filter((item) => item !== row)"
                :label="t('lab.removeNamed', { name: row.tag })"
              />
            </td>
          </tr>
        </Table>
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-text-secondary"
        >
          <span>{{ t('lab.sampleNodeAvailability') }}</span>
          <SegmentedProgress
            :percent="
              rows.length
                ? (rows.filter((row) => row.status === 'Ready').length / rows.length) * 100
                : 0
            "
            :steps="6"
            show-info
            :aria-label="t('lab.sampleNodeAvailability')"
          />
        </div>
      </Card>

      <Card>
        <form
          id="lab-outbound-form"
          class="space-y-4"
          novalidate
          @submit.prevent="saveSample"
        >
          <div>
            <h3 class="text-lg font-semibold">{{ t('lab.outboundEditor') }}</h3>
            <p class="mt-1 text-xs text-text-secondary">
              {{ t('lab.saveASampleToSeeItAppearInTheTable') }}
            </p>
          </div>
          <Input
            v-model="tag"
            :label="t('lab.name')"
            required
            :error="tagError"
          />
          <Input
            v-model="server"
            :label="t('lab.server')"
            required
            :error="serverError"
          />
          <div class="grid grid-cols-2 gap-3">
            <Input
              v-model="port"
              :label="t('lab.port')"
              type="number"
              :min="1"
              :max="65535"
              required
              :error="portError"
            />
            <div>
              <label
                for="lab-protocol"
                class="mb-1 block font-medium"
              >
                {{ t('lab.protocol') }}
              </label>
              <Select
                v-model="protocol"
                input-id="lab-protocol"
                :aria-label="t('lab.protocol')"
                :options="protocols"
                filter
                :filter-placeholder="t('lab.searchProtocols')"
                class="w-full"
              />
            </div>
          </div>
          <label class="flex items-center gap-2">
            <input
              v-model="enabled"
              type="checkbox"
              class="h-4 w-4 accent-primary"
            />
            {{ t('lab.markThisSampleAsReady') }}
          </label>
          <div class="flex items-center justify-between gap-3 border-t border-border pt-3">
            <span
              class="text-xs text-text-secondary"
              role="status"
            >
              {{ saveFeedback || t('lab.localSampleOnly') }}
            </span>
            <Button
              type="submit"
              size="sm"
            >
              <CheckIcon
                class="h-4 w-4"
                aria-hidden="true"
              />
              {{ t('lab.saveSample') }}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  </section>
</template>
