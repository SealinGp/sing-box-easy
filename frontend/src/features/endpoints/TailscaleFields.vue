<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Endpoint } from './client'

import AddressList from './AddressList.vue'
import Input from '../../shared/ui/Input.vue'
const draft = defineModel<Endpoint>({ required: true })
const { t } = useI18n()
</script>
<template>
  <Input
    v-model="draft.hostname"
    :label="t('ep.hostname')"
  />
  <Input
    v-model="draft.auth_key"
    type="password"
    autocomplete="new-password"
    :label="t('ep.auth')"
  />
  <Input
    v-model="draft.state_directory"
    :label="t('ep.state')"
  />
  <Input
    v-model="draft.control_url"
    :label="t('ep.control')"
    type="url"
  />
  <label class="flex items-center gap-2">
    <input
      type="checkbox"
      v-model="draft.ephemeral"
    />
    {{ t('ep.ephemeral') }}
  </label>
  <label class="flex items-center gap-2">
    <input
      type="checkbox"
      v-model="draft.accept_routes"
    />
    {{ t('ep.accept') }}
  </label>
  <AddressList
    :label="t('ep.routes')"
    :value="draft.advertise_routes"
    placeholder="192.168.1.0/24"
    @update:value="draft.advertise_routes = $event"
  />
  <label class="flex items-center gap-2">
    <input
      type="checkbox"
      v-model="draft.advertise_exit_node"
    />
    {{ t('ep.advertise') }}
  </label>
  <Input
    v-model="draft.exit_node"
    :label="t('ep.exit')"
  />
  <label
    v-if="draft.exit_node"
    class="flex items-center gap-2"
  >
    <input
      type="checkbox"
      v-model="draft.exit_node_allow_lan_access"
    />
    {{ t('ep.lan') }}
  </label>
</template>
