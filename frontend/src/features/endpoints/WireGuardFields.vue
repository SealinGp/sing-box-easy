<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Endpoint } from './client'
import { numeric } from './form'
import AddressList from './AddressList.vue'
import Input from '../../shared/ui/Input.vue'
import Button from '../../shared/ui/Button.vue'
const draft = defineModel<Endpoint>({ required: true })
const { t } = useI18n()
function addPeer() {
  ;(draft.value.peers ??= []).push({})
}
</script>
<template>
  <AddressList
    :label="t('ep.address')"
    :value="draft.address"
    placeholder="10.0.0.1/32, fd00::1/128"
    @update:value="draft.address = $event"
  />
  <Input
    v-model="draft.private_key"
    type="password"
    autocomplete="new-password"
    :label="t('ep.privateKey')"
  />
  <div class="grid grid-cols-2 gap-3">
    <Input
      :label="t('ep.listen')"
      type="number"
      min="0"
      max="65535"
      :model-value="draft.listen_port"
      @update:model-value="draft.listen_port = numeric($event)"
    />
    <Input
      label="MTU"
      type="number"
      min="1"
      :model-value="draft.mtu"
      @update:model-value="draft.mtu = numeric($event)"
    />
  </div>
  <label class="flex items-center gap-2">
    <input
      v-model="draft.system"
      type="checkbox"
    />
    {{ t('ep.system') }}
  </label>
  <Input
    v-if="draft.system"
    v-model="draft.name"
    :label="t('ep.interface')"
    placeholder="wg0"
  />
  <fieldset
    v-for="(peer, i) in draft.peers"
    :key="i"
    class="grid min-w-0 gap-3 rounded-xl border border-border bg-bg-secondary p-3"
  >
    <legend class="px-1 font-semibold">{{ t('ep.peer') }} {{ i + 1 }}</legend>
    <div class="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
      <Input
        v-model="peer.address"
        :label="t('ep.host')"
        :placeholder="t('ep.dynamic')"
      />
      <Input
        type="number"
        :model-value="peer.port"
        :label="t('ep.port')"
        min="1"
        max="65535"
        @update:model-value="peer.port = numeric($event)"
      />
    </div>
    <Input
      v-model="peer.public_key"
      :label="t('ep.publicKey')"
    />
    <Input
      v-model="peer.pre_shared_key"
      type="password"
      autocomplete="new-password"
      :label="t('ep.psk')"
    />
    <AddressList
      :label="t('ep.allowed')"
      :value="peer.allowed_ips"
      placeholder="0.0.0.0/0, ::/0"
      @update:value="peer.allowed_ips = $event"
    />
    <div class="flex items-end justify-between gap-2">
      <Input
        :model-value="peer.persistent_keepalive_interval"
        type="number"
        min="0"
        max="65535"
        field-size="compact"
        :label="t('ep.keepAlive')"
        @update:model-value="peer.persistent_keepalive_interval = numeric($event)"
      />
      <Button
        variant="ghost"
        size="sm"
        class="shrink-0 text-danger"
        @click="draft.peers?.splice(i, 1)"
      >
        {{ t('ep.removePeer') }}
      </Button>
    </div>
  </fieldset>
  <Button
    variant="secondary"
    @click="addPeer"
  >
    + {{ t('ep.addPeer') }}
  </Button>
</template>
