<script setup lang="ts">
import ProxyLink from '../../ui/ProxyLink.vue'
/**
 * Renders ONE schema field, picking the control from its resolved entry.
 *
 * Domain-agnostic: it is given a ResolvedField and a value, and never learns
 * whether it is drawing an inbound or a DNS server. The `control` value is
 * already decided by the schema, so this never branches on a field's name —
 * the one exception being the composite controls (`users`, `hosts`), which
 * need a dedicated editor rather than a text box.
 *
 * Split out of SchemaFieldsEditor so orchestration (which fields are visible,
 * which can be added or removed) stays readable next to rendering (which
 * control a `duration` gets).
 */
import { useEndpointActions } from '../endpointActions'
const actions = useEndpointActions()
function selectCreated(tag: string) {
  const values = Array.isArray(props.value) ? props.value : []
  emit('change', props.field.control === 'outbound-list' ? [...values, tag] : tag)
}
import { useConfigCatalog } from '../catalog'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { dnsServerOptionLabel } from '../dnsServerLabel'
import { FILTER_THRESHOLD } from '../../ui/selectFilter'
import Input from '../../ui/Input.vue'
import ChipsField from '../../ui/ChipsField.vue'
import JsonField from '../../ui/JsonField.vue'
import UsersEditor from './UsersEditor.vue'
import HostsEditor from './HostsEditor.vue'
import LanClientPicker from './LanClientPicker.vue'
import InboundPicker from './InboundPicker.vue'
import InboundTLSFields from './InboundTLSFields.vue'
import { MultiSelect, Select } from '../../ui/volt'
import type { ResolvedField } from '../../../schemas/optionSchema'
import type { UserFieldSpec } from '../../../schemas/inboundFields'

const props = defineProps<{
  field: ResolvedField
  value: unknown
  /**
   * The whole record being edited, for controls that depend on a sibling
   * field. A selector's `default` must name one of its own `outbounds`, and a
   * group must not list itself.
   */
  record?: Record<string, unknown>
  userFields?: UserFieldSpec[]
  disabled?: boolean
}>()

const emit = defineEmits<{
  change: [value: unknown]
  validity: [valid: boolean]
  /** Several fields at once, for a template that spans the record. */
  patch: [fields: Record<string, unknown>]
}>()

const { t } = useI18n()

/**
 * Outbound tags for a `detour` picker. Fetched lazily and only when a detour
 * field is actually rendered, so a form with no detour costs no request.
 * A tag must be picked rather than typed: naming an outbound that does not
 * exist makes sing-box reject the whole config, and the typo is invisible
 * until the next validate.
 */
const catalog = useConfigCatalog()
const { outbounds, endpoints, outboundsLoading, dnsServers, ruleSets } = catalog

onMounted(() => {
  const wantsOutbounds =
    props.field.control === 'outbound' || props.field.control === 'outbound-list'
  if (wantsOutbounds && outbounds.value.length === 0 && !outboundsLoading.value) {
    catalog.fetchOutbounds().catch(() => {
      // Non-fatal: the picker falls back to whatever the record already holds.
    })
  }

  if (props.field.control === 'dns-server' && dnsServers.value.length === 0) {
    catalog.fetchDNSServers().catch(() => {
      // Non-fatal: the picker falls back to whatever the record already holds.
    })
  }

  if (props.field.control === 'rule-set') {
    // ensureRuleSets loads once per session and collapses concurrent callers,
    // so several rule dialogs opening in a row do not refetch.
    catalog.ensureRuleSets()
  }
})

/**
 * Rule-set tags for a rule's `rule_set`.
 *
 * A tag that does not exist in `route.rule_sets` makes sing-box reject the whole
 * config, and the typo is invisible until the next validate — so tags are picked,
 * never typed.
 */
const ruleSetOptions = computed(() => {
  const options = (ruleSets.value ?? [])
    .filter((rs) => !!rs.tag)
    .map((rs) => ({
      value: rs.tag as string,
      label: t('route.rules.ruleSetLabel', {
        tag: rs.tag,
        type: rs.type || 'local',
        format: rs.format || 'source',
      }),
    }))

  // A rule can name a rule set that was since renamed or deleted. MultiSelect
  // renders nothing for a value it has no option for, so that tag would vanish
  // from the form while still living in the rule — and the next save would look
  // like the operator had removed it. Surface it as a flagged option instead.
  const known = new Set(options.map((o) => o.value))
  for (const tag of Array.isArray(props.value) ? (props.value as string[]) : []) {
    if (known.has(tag)) continue
    known.add(tag)
    options.push({ value: tag, label: t('route.rules.ruleSetMissing', { tag }) })
  }

  return options
})

/**
 * DNS servers for a rule's `server`.
 *
 * The label carries the address and transport, not just the tag — picking the
 * right DNS server for a rule is impossible from a bare tag, which is why this
 * cannot be a plain 'select' over strings.
 */
const dnsServerOptions = computed(() => {
  const options = (dnsServers.value ?? [])
    .filter((server) => server.tag)
    .map((server) => ({ value: server.tag, label: dnsServerOptionLabel(server) }))

  // A rule can name a server that was since renamed or deleted. Dropping it from
  // the options would clear the select, and the next save would look like the
  // operator had removed the server themselves.
  const current = props.value
  if (typeof current === 'string' && current && !options.some((o) => o.value === current)) {
    options.push({ value: current, label: t('common.missingTag', { tag: current }) })
  }

  return options
})

/** Tags of every other outbound, for a group's member list. */
const groupMemberOptions = computed(() => {
  const selfTag = typeof props.record?.tag === 'string' ? props.record.tag : ''
  const options = outbounds.value
    .filter((outbound) => outbound.tag && outbound.tag !== selfTag)
    .map((outbound) => ({ value: outbound.tag as string, label: outbound.tag as string }))

  for (const ep of endpoints.value) {
    if (ep.tag && ep.tag !== selfTag)
      options.push({
        value: ep.tag,
        label: t('common.endpointTag', { tag: ep.tag, type: ep.type }),
      })
  }
  // A group can reference a tag that was since renamed or deleted. Dropping it
  // from the options would drop it from the chips too, and the next save would
  // look like the operator had removed a member. Keep it, flagged.
  const known = new Set(options.map((option) => option.value))
  for (const tag of Array.isArray(props.value) ? (props.value as string[]) : []) {
    if (known.has(tag)) continue
    known.add(tag)
    options.push({ value: tag, label: t('common.missingTag', { tag }) })
  }

  return options
})

/**
 * A selector's `default` — one of the tags currently in its own `outbounds`.
 *
 * sing-box fails at START with "default outbound not found" when it names
 * anything else, which `sing-box check` does not catch, so the picker simply
 * cannot offer an invalid value.
 */
const memberOptions = computed(() => {
  const members = Array.isArray(props.record?.outbounds) ? (props.record.outbounds as string[]) : []
  return [
    { value: '', label: t('outbounds.form.defaultFirst') },
    ...members.map((tag) => ({ value: tag, label: tag })),
  ]
})

const outboundOptions = computed(() => {
  // Omitting a dialer's detour means direct dialing. A route's outbound
  // must instead name a real outbound; an empty 'Direct' option is invalid.
  const options: { value: string; label: string }[] =
    props.field.key === 'detour' ? [{ value: '', label: t('common.direct') }] : []
  for (const outbound of outbounds.value) {
    if (outbound.tag) options.push({ value: outbound.tag, label: outbound.tag })
  }
  // Endpoints dial by tag exactly like an outbound. Labelled, because the two
  // are edited in different places and a bare tag does not say which.
  for (const endpoint of endpoints.value) {
    if (!endpoint.tag || options.some((o) => o.value === endpoint.tag)) continue
    options.push({
      value: endpoint.tag,
      label: t('common.endpointTag', { tag: endpoint.tag, type: endpoint.type || 'endpoint' }),
    })
  }
  // A detour naming an outbound that was since renamed would otherwise vanish
  // from the picker while still living in the config, and the next save would
  // look like the operator had cleared it. Surface it instead.
  const current = props.value
  if (typeof current === 'string' && current && !options.some((o) => o.value === current)) {
    options.push({ value: current, label: t('common.missingTag', { tag: current }) })
  }
  return options
})

const selectOptions = computed(() =>
  (props.field.options ?? []).map((value) => ({ value, label: value })),
)

/**
 * Chips models `string[]`, but several list fields are numeric on the wire
 * (`include_uid`, `exclude_uid`). Round-trip through strings and convert back
 * only for entries that are entirely digits, so a range like "1000:2000" — which
 * sing-box accepts for the *_range variants — survives as a string.
 */
const chipsValue = computed(() =>
  Array.isArray(props.value) ? props.value.map((entry) => String(entry)) : [],
)

function onChips(next: string[]) {
  if (props.field.item === 'number') {
    emit(
      'change',
      next.map((entry) => (/^\d+$/.test(entry) ? Number(entry) : entry)),
    )
    return
  }
  emit('change', next)
}

function onNumber(raw: string | number) {
  // An emptied number input must clear the key, not write NaN or 0 — `0` is a
  // meaningful value for several sing-box fields (a listen_port of 0 asks it to
  // pick one), so it cannot double as "unset".
  if (raw === '' || raw === null || raw === undefined) {
    emit('change', undefined)
    return
  }
  const parsed = Number(raw)
  emit('change', Number.isNaN(parsed) ? undefined : parsed)
}
</script>

<template>
  <UsersEditor
    v-if="field.control === 'users'"
    :modelValue="value as Record<string, unknown>[] | undefined"
    :fields="userFields ?? []"
    @update:modelValue="(v) => emit('change', v)"
  />

  <HostsEditor
    v-else-if="field.control === 'hosts'"
    @validity="(valid) => emit('validity', valid)"
    :modelValue="value as Record<string, string | string[]> | undefined"
    @update:modelValue="(v) => emit('change', v)"
  />

  <JsonField
    v-else-if="field.control === 'json'"
    :modelValue="value"
    :disabled="disabled"
    @update:modelValue="(v) => emit('change', v)"
  />

  <ChipsField
    v-else-if="field.control === 'chips'"
    :modelValue="chipsValue"
    :placeholder="field.placeholder"
    :disabled="disabled"
    @update:modelValue="onChips"
  />

  <LanClientPicker
    v-else-if="field.control === 'lan-mac' || field.control === 'lan-hostname'"
    :mode="field.control === 'lan-mac' ? 'mac' : 'hostname'"
    :value="value"
    :placeholder="field.placeholder"
    :disabled="disabled"
    @change="(v) => emit('change', v)"
  />

  <MultiSelect
    v-else-if="field.control === 'outbound-list'"
    class="w-full"
    :modelValue="Array.isArray(value) ? value : []"
    :options="groupMemberOptions"
    optionLabel="label"
    optionValue="value"
    display="chip"
    filter
    :disabled="disabled"
    :placeholder="t('outbounds.form.outboundsPlaceholder')"
    :emptyMessage="t('outbounds.form.outboundsNone')"
    @update:modelValue="
      (v: unknown) => emit('change', Array.isArray(v) && v.length ? v : undefined)
    "
  />

  <InboundPicker
    v-else-if="field.control === 'inbound' || field.control === 'inbound-list'"
    :multiple="field.control === 'inbound-list'"
    :value="value"
    :self="record?.tag"
    :disabled="disabled"
    @change="(v) => emit('change', v)"
  />

  <InboundTLSFields
    v-else-if="field.control === 'inbound-tls'"
    :value="value"
    :record="record ?? {}"
    :disabled="disabled"
    @change="(v) => emit('change', v)"
    @patch="(fields) => emit('patch', fields)"
  />

  <Select
    v-else-if="field.control === 'outbound-member'"
    class="w-full"
    :modelValue="value ?? ''"
    :options="memberOptions"
    optionLabel="label"
    optionValue="value"
    filter
    :filterPlaceholder="t('route.rules.placeholders.outboundSearch')"
    :emptyFilterMessage="t('route.rules.outboundNoMatch')"
    :disabled="disabled"
    @update:modelValue="(v: unknown) => emit('change', v === '' ? undefined : v)"
  />

  <MultiSelect
    v-else-if="field.control === 'rule-set'"
    class="w-full"
    :modelValue="Array.isArray(value) ? value : value ? [value] : []"
    :options="ruleSetOptions"
    optionLabel="label"
    optionValue="value"
    display="chip"
    filter
    :disabled="disabled"
    :placeholder="t('route.rules.placeholders.ruleSet')"
    :emptyMessage="t('route.rules.ruleSetEmpty')"
    @update:modelValue="
      (v: unknown) => emit('change', Array.isArray(v) && v.length ? v : undefined)
    "
  />

  <Select
    v-else-if="field.control === 'dns-server'"
    class="w-full"
    :modelValue="value ?? ''"
    :options="dnsServerOptions"
    optionLabel="label"
    optionValue="value"
    filter
    :filterPlaceholder="t('common.search')"
    :emptyFilterMessage="t('common.noMatch')"
    :disabled="disabled"
    :placeholder="t('dns.rules.serverSelect')"
    @update:modelValue="(v: unknown) => emit('change', v === '' ? undefined : v)"
  />

  <!-- `filter` for the same reason the rule-set picker has it: a production
       config carries 50+ subscription nodes, and an unfiltered list of that
       length is scrolled, not read. -->
  <Select
    v-else-if="field.control === 'outbound'"
    class="w-full"
    :placeholder="t('route.rules.placeholders.outbound')"
    :modelValue="value ?? ''"
    :options="outboundOptions"
    optionLabel="label"
    optionValue="value"
    filter
    :filterPlaceholder="t('route.rules.placeholders.outboundSearch')"
    :emptyFilterMessage="t('route.rules.outboundNoMatch')"
    :loading="outboundsLoading"
    :disabled="disabled"
    @update:modelValue="(v: unknown) => emit('change', v === '' ? undefined : v)"
  />

  <!-- One control renders every curated enum, from 2 entries (`ip_version`) to
       9 (shadowsocks `method`), so the filter is bound to the actual length
       rather than switched on for all of them: a search box over two options is
       noise. -->
  <Select
    v-else-if="field.control === 'select'"
    class="w-full"
    :modelValue="value ?? ''"
    :options="selectOptions"
    optionLabel="label"
    optionValue="value"
    :filter="selectOptions.length >= FILTER_THRESHOLD"
    :filterPlaceholder="t('common.search')"
    :emptyFilterMessage="t('common.noMatch')"
    :disabled="disabled"
    @update:modelValue="(v: unknown) => emit('change', v)"
  />

  <label
    v-else-if="field.control === 'switch'"
    class="flex items-center gap-2 cursor-pointer select-none"
  >
    <input
      type="checkbox"
      :checked="value === true"
      :disabled="disabled"
      class="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
      @change="emit('change', ($event.target as HTMLInputElement).checked)"
    />
    <span class="text-sm text-gray-700 dark:text-gray-300">
      {{ t('inbounds.form.enabled') }}
    </span>
  </label>

  <Input
    v-else-if="field.control === 'number'"
    :modelValue="(value as number | undefined) ?? ''"
    type="number"
    :placeholder="field.placeholder"
    :disabled="disabled"
    @update:modelValue="onNumber"
  />

  <Input
    v-else
    :modelValue="
      field.kind === 'duration' && typeof value === 'number'
        ? `${value}ns`
        : ((value as string | undefined) ?? '')
    "
    :type="field.control === 'password' ? 'password' : 'text'"
    :placeholder="field.placeholder ?? (field.kind === 'duration' ? '5m' : undefined)"
    :disabled="disabled"
    @update:modelValue="(v) => emit('change', v === '' ? undefined : v)"
  />
  <ProxyLink
    v-if="
      (field.control === 'outbound' || field.control === 'outbound-member') &&
      typeof value === 'string' &&
      value
    "
    :tag="value"
    class="text-xs"
  >
    {{ t('proxies.openFocused', { name: value }) }}
  </ProxyLink>
  <button
    v-if="
      !disabled &&
      actions?.admin.value &&
      (field.control === 'outbound' || field.control === 'outbound-list')
    "
    class="py-1 text-xs text-primary"
    type="button"
    @click="actions.create(selectCreated)"
  >
    + {{ t('ep.create') }}
  </button>
  <details
    v-if="field.control === 'outbound-list' && Array.isArray(value) && value.length"
    class="text-xs"
  >
    <summary class="cursor-pointer">{{ t('nav.proxies') }} ({{ value.length }})</summary>
    <div class="mt-1 flex flex-wrap gap-x-3 gap-y-1">
      <ProxyLink
        v-for="tag in value"
        :key="tag"
        :tag="tag"
      />
    </div>
  </details>
</template>
