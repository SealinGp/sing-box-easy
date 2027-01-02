<script setup lang="ts">
import OutboundsList from '../features/outbounds/OutboundsList.vue'
import SubscriptionSource from '../features/subscriptions/SubscriptionSource.vue'
import { useSubscriptionNames } from '../features/subscriptions/useSubscriptionNames'
import {
  nodeSubscriptionId,
  nodeNameWithoutSubscription,
} from '../features/subscriptions/nodeSubscription'
const names = useSubscriptionNames()
const subscriptionName = (tag: string) => names.value[nodeSubscriptionId(tag)]
</script>

<template>
  <OutboundsList
    :subscription-name="subscriptionName"
    :subscription-id="nodeSubscriptionId"
    :subscriptions="names"
    :node-label="nodeNameWithoutSubscription"
  >
    <template #source="{ tag }"><SubscriptionSource :name="tag" /></template>
  </OutboundsList>
</template>
